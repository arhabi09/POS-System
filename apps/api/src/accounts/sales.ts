import { restrictedSince } from '@pos/backend-subscription';
import { execute } from './payments.js';
import { createHash, randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  ForbiddenException,
  NotFoundException,
  Get,
  HttpException,
  Inject,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { AppError, DomainError } from '@pos/backend-shared-kernel';
import { lockCustomer } from '@pos/backend-customer';

import { canonicalJson } from '@pos/business-logic';
import {
  approveRequest,
  deviceStatus,
  reviewInput,
  shiftSettlement,
  pushRequest,
  refundRequest,
  salesSettingsInput,
  sellsFood,
  promotionInput,
  type PushStatus,
  type SyncEvent,
} from '@pos/contracts';
import { inventory, type SaleAction } from '@pos/backend-inventory';
import { masters, products } from '@pos/backend-catalog';
import { quote } from '@pos/backend-pricing';
import { periodOpen, postEventJournal } from '@pos/backend-accounting';
import { recordCashPayment } from '@pos/backend-payment';
import { drawerExpected, recordDrawer } from '@pos/backend-cash-management';
import {
  closeShift,
  completeSale,
  createApproval,
  devices,
  markReviewed,
  reviewOutlet,
  reviewQueue,
  forceCloseShift,
  handoverShift,
  receiptLookup,
  refundSale,
  voidCart,
  type RefundHooks,
  moveCash,
  openShift,
  salesDay,
  orderDetail,
  salesState,
  shiftEntries,
  promotions,
  savePromotion,
  saveSettings,
  settleShift,
  shiftExists,
  type SalesContext,
  type SalesHooks,
} from '@pos/backend-sales';
import { parse } from './security.js';
import { moveStock } from './stock.js';
import { Sessions } from './sessions.js';
import { cashier, checkPin } from './terminals.js';
import { selectTenant } from '@pos/backend-core';

import { ordinarySale, returnSale } from './kitchen-stock.js';
export { scope } from './scope.js';
import { scope } from './scope.js';
import { openBills } from './workspaces.js';
export function hooks(db: EntityManager, ctx: SalesContext): SalesHooks {
  return {
    async customerLimit(id) {
      return (await lockCustomer(db, ctx.tid, id))?.limit;
    },
    async price(variant, unit, quantity, date) {
      const [row] = await db.query<{ price: string; rules: never[]; factor: string }[]>(
        `SELECT trim_scale(p.price)::text price,p.rules,trim_scale(u.factor)::text factor FROM pricing.product_prices p
 JOIN catalog.product_units u USING(tenant_id,variant_id,unit_id) WHERE p.variant_id=$1 AND p.unit_id=$2`,
        [variant, unit],
      );
      if (!row) return null;
      const q = quote(
        {
          factor: row.factor,
          price: row.price,
          rules: row.rules,
        },
        { quantity, outlet: ctx.oid, group: 'all' },
        date,
      );
      return { price: q.price, factor: row.factor };
    },
    async stock(lines, receipt, businessDate) {
      const actions: SaleAction[] = (
        await ordinarySale(db, { ...ctx, owner: false }, lines, businessDate, receipt)
      ).map((l) => ({
        kind: 'sale',
        requestId: l.id,
        variant: l.variant,
        location: 'store',
        quantity: l.quantity,
        reason: receipt,
      }));
      const result = await moveStock(
        db,
        { tid: ctx.tid, mid: ctx.mid, oid: ctx.oid, owner: false, permissions: ctx.permissions },
        actions,
        { businessDate },
      );
      return result.short;
    },
    journal: (source, businessDate, kind, lines) =>
      postEventJournal(db, ctx.tid, source, businessDate, kind, lines, ctx.oid),
    drawer: (e) => recordDrawer(db, ctx.tid, { ...e, actor: ctx.mid }),
    drawerExpected: (shift) => drawerExpected(db, shift),
    async permissionsOf(mid) {
      try {
        return (await cashier(db, mid, ctx.oid, true)).permissions;
      } catch {
        return [];
      }
    },
    payment: (p) => recordCashPayment(db, ctx.tid, p),
  };
}

export function refundHooks(db: EntityManager, ctx: SalesContext): RefundHooks {
  const base = hooks(db, ctx);
  return {
    journal: (source, date, kind, lines) => base.journal(source, date, kind, lines),
    drawer: (e) => base.drawer(e),
    returnStock: (lines, reason, businessDate) => returnSale(db, ctx, lines, reason, businessDate),
  };
}

async function apply(db: EntityManager, ctx: SalesContext, e: SyncEvent) {
  const h = hooks(db, ctx);
  switch (e.type) {
    case 'shift.opened': {
      const [old] = await db.query<{ id: string }[]>(
        `SELECT s.id FROM sales.shifts s JOIN identity.devices d ON d.id=s.device_id
 WHERE d.id=$1 AND d.personal AND s.status='open' AND s.business_date<$2 AND s.opened_by=$3
 AND EXISTS(SELECT FROM core.tenant_memberships WHERE id=$3 AND is_owner)
 AND NOT EXISTS(SELECT FROM core.tenant_memberships WHERE NOT is_owner AND status='active') FOR UPDATE OF s`,
        [ctx.did, e.businessDate, ctx.mid],
      );
      if (old)
        await forceCloseShift(
          db,
          old.id,
          ctx.mid,
          'Belum dihitung',
          await drawerExpected(db, old.id),
        );
      return openShift(db, ctx, e, h);
    }
    case 'cash.moved':
      return moveCash(db, ctx, e, h);
    case 'sales.order.completed': {
      const sale = await completeSale(db, ctx, e, h);
      const p = e.payload;
      if (p.credit?.kind === 'digital') {
        const report = p.credit.report ?? p.credit.transfer;
        if (!report || (p.credit.report && p.credit.transfer)) throw new ForbiddenException();
        const { id, method, version, reference, confirmed } = report;
        const [shift] = await db.query<{ date: string; cashier: string }[]>(
          'SELECT business_date::text date,cashier FROM sales.shifts WHERE id=$1',
          [p.shift],
        );
        if (!shift) throw new ForbiddenException();
        const actor = {
          businessDate: shift.date,
          id: ctx.mid,
          outlet: ctx.oid,
          terminal: ctx.register,
          shift: p.shift,
          owner: false,
          verifier: false,
          cashier: true,
          pinVerified: false,
          specialApproval: false,
        };
        const result = await execute(db, ctx.tid, actor, {
          type: 'report',
          id,
          method,
          version,
          order: p.id,
          reference,
          ...(p.credit.report
            ? {
                issuedAt: p.credit.report.issuedAt,
                expiresAt: p.credit.report.expiresAt,
                paidAt: e.occurredAt,
              }
            : { evidence: p.credit.transfer?.evidence }),
          amount: String(
            BigInt(p.totals.total) - BigInt(p.payment.tendered) + BigInt(p.payment.change),
          ),
        });
        if (
          confirmed &&
          result.status === 'pending' &&
          p.cashier === ctx.mid &&
          shift.cashier === ctx.mid
        )
          await execute(db, ctx.tid, actor, {
            type: 'decide',
            id: randomUUID(),
            report: id,
            accept: true,
          });
      }
      return sale;
    }
    case 'shift.closed':
      return closeShift(db, ctx, e, h);
    case 'sales.cart.voided':
      return voidCart(db, ctx, e);
    case 'shift.handover':
      return handoverShift(db, ctx, e, h);
  }
}
const shiftOf = (e: SyncEvent) => ('shift' in e.payload ? e.payload.shift : null);

@Controller()
export class SalesController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}

  @Get('identity/cashier/sales')
  async state(@Req() req: FastifyRequest) {
    const v = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      const [tenant] = await db.query<{ type: string }[]>(
        'SELECT business_type type FROM core.tenants WHERE id=$1',
        [ctx.tid],
      );
      // Tagihan yang telanjur terbuka tetap harus dapat dilunasi dari kasir.
      const fnb = sellsFood(tenant?.type ?? '') || (await openBills(db, ctx.oid));
      const retail = tenant?.type === 'retail';
      return {
        ...(await salesState(db, ctx)),
        fnb,
        retail,
        canCreateRetailItem:
          retail &&
          ctx.permissions.includes('products.read') &&
          ctx.permissions.includes('products.create'),
      };
    });
  }

  /** Isi laci dan rekap shift terminal ini, diminta setelah kasir mengirim hitungan. */
  @Get('identity/cashier/shifts/:shift')
  async entries(@Req() req: FastifyRequest, @Param('shift') shift: string) {
    const v = await this.sessions.security.verifyCashier(req);
    const id = parse(z.uuid(), shift);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      if (!ctx.permissions.includes('cash.record')) throw new ForbiddenException();
      return shiftEntries(db, ctx, id);
    });
  }

  @Post('mobile/close-day')
  async closeDay(@Req() req: FastifyRequest, @Body() body: unknown) {
    const v = await this.sessions.security.verifyCashier(req);
    const { shift } = parse(z.strictObject({ shift: z.uuid() }), body);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      const [ok] = await db.query<unknown[]>(
        `SELECT 1 FROM sales.shifts s JOIN identity.devices d ON d.id=s.device_id JOIN core.tenant_memberships m ON m.id=s.opened_by
      WHERE s.id=$1 AND d.id=$2 AND d.personal AND m.id=$3 AND m.is_owner AND NOT EXISTS(SELECT FROM core.tenant_memberships WHERE status='active' AND NOT is_owner) FOR UPDATE OF s`,
        [shift, ctx.did, ctx.mid],
      );
      if (!ok) throw new ForbiddenException();
      await forceCloseShift(db, shift, ctx.mid, 'Belum dihitung', await drawerExpected(db, shift));
      return { ok: true };
    });
  }
  @Post('mobile/counts')
  counts(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { outlet } = parse(z.strictObject({ outlet: z.uuid() }), body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (!a?.is_owner || !a.outlets.includes(outlet)) throw new ForbiddenException();
      return actor.db.query<{ id: string; day: string; name: string }[]>(
        `SELECT s.id,s.business_date::text AS day,r.name FROM sales.shifts s JOIN identity.devices d ON d.id=s.device_id JOIN core.registers r ON r.id=s.register_id WHERE s.outlet_id=$1 AND d.personal AND s.status='closed' AND s.counted_total IS NULL ORDER BY s.business_date,s.closed_at`,
        [outlet],
      );
    });
  }
  @Post('mobile/approve')
  async ownerApproval(@Req() req: FastifyRequest, @Body() body: unknown) {
    const v = await this.sessions.security.verifyCashier(req);
    const input = parse(
      approveRequest
        .omit({ code: true, pin: true })
        .extend({ action: z.enum(['refund', 'price']), reason: z.string().trim().min(1).max(250) }),
      body,
    );
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      const [ok] = await db.query<unknown[]>(
        `SELECT 1 FROM core.tenant_memberships m JOIN identity.devices d ON d.registered_by=m.user_id
 WHERE d.id=$1 AND d.personal AND m.id=$2 AND m.is_owner AND NOT EXISTS(SELECT FROM core.tenant_memberships WHERE status='active' AND NOT is_owner)`,
        [ctx.did, ctx.mid],
      );
      if (!ok) throw new ForbiddenException();
      const approval = await createApproval(
        db,
        ctx,
        { mid: ctx.mid, permissions: ctx.permissions, owner: true },
        input,
      );
      await db.query(
        'INSERT INTO identity.mobile_reasons(tenant_id,approval,reason) VALUES($1,$2,$3)',
        [ctx.tid, approval, input.reason],
      );
      return { approval };
    });
  }
  @Post('identity/cashier/approve')
  async approve(@Req() req: FastifyRequest, @Body() body: unknown) {
    const v = await this.sessions.security.verifyCashier(req);
    const input = parse(approveRequest, body);
    const result = await this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      const checked = await checkPin(db, input.code, input.pin, ctx.oid);
      if ('error' in checked) return checked;
      const [m] = await db.query<{ owner: boolean }[]>(
        'SELECT is_owner owner FROM core.tenant_memberships WHERE id=$1',
        [checked.mid],
      );
      const profile = await cashier(db, checked.mid, ctx.oid);
      const approval = await createApproval(
        db,
        ctx,
        { mid: checked.mid, permissions: profile.permissions, owner: m?.owner ?? false },
        input,
      );
      return { approval };
    });
    if ('error' in result)
      throw new HttpException(
        result.error === 423 ? 'PIN terkunci selama 15 menit.' : 'Kode atau PIN salah.',
        result.error,
      );
    return result;
  }

  @Post('identity/cashier/refund')
  async refund(@Req() req: FastifyRequest, @Body() body: unknown) {
    const v = await this.sessions.security.verifyCashier(req);
    const input = parse(refundRequest, body);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      return refundSale(db, ctx, input, refundHooks(db, ctx));
    });
  }

  @Get('identity/cashier/receipts/:receipt')
  async receipt(@Req() req: FastifyRequest, @Param('receipt') receipt: string) {
    const v = await this.sessions.security.verifyCashier(req);
    const number = parse(z.string().regex(/^[A-Z0-9-]{8,40}$/), receipt);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      return receiptLookup(db, number, ctx.oid);
    });
  }

  @Get('identity/cashier/snapshot')
  async snapshot(@Req() req: FastifyRequest, @Query('version') version?: string) {
    const v = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      const { categories, units } = await masters(db);
      const code = (id: string) => units.find((u) => u.id === id)?.code ?? '';
      const items = (await products(db))
        .filter((p) => p.active)
        .flatMap((p) =>
          p.variants
            .filter((x) => x.active && x.id)
            .map((x) => ({
              variantId: x.id ?? '',
              name: p.name,
              variant: x.name,
              sku: x.sku,
              category: categories.find((c) => c.id === p.category)?.name ?? '',
              units: x.units.map((u) => ({
                unit: u.unit,
                code: code(u.unit),
                fractional: units.find((y) => y.id === u.unit)?.fractional ?? false,
                factor: u.factor,
                internal: u.internal,
                supplier: u.supplier,
                price: u.price,
                rules: u.rules.filter((r) => !r.outlet || r.outlet === ctx.oid),
              })),
            })),
        );
      const stock = ctx.permissions.includes('inventory.read')
        ? (
            await inventory(db, {
              tid: ctx.tid,
              mid: ctx.mid,
              oid: ctx.oid,
              owner: false,
              permissions: ctx.permissions,
            })
          ).items.map((i) => ({ variant: i.variant, available: i.store.available }))
        : [];
      const hash = createHash('sha256').update(canonicalJson({ items, stock })).digest('hex');
      const serverTime = new Date().toISOString();
      if (version === hash) return { version: hash, unchanged: true, serverTime };
      return { version: hash, serverTime, items, stock };
    });
  }

  @Post('sync/status')
  async status(@Req() req: FastifyRequest, @Body() body: unknown) {
    const v = await this.sessions.security.verifyCashier(req);
    const input = parse(deviceStatus, body);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      await db.query(
        `INSERT INTO sync.device_status(tenant_id,device_id,membership_id,pending,failed,last_sync,device_time,app_version)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(tenant_id,device_id) DO UPDATE SET membership_id=excluded.membership_id,
 pending=excluded.pending,failed=excluded.failed,last_sync=excluded.last_sync,device_time=excluded.device_time,
 app_version=excluded.app_version,reported_at=clock_timestamp()`,
        [
          ctx.tid,
          v.did,
          ctx.mid,
          input.pending,
          input.failed,
          input.lastSync,
          input.deviceTime,
          input.appVersion,
        ],
      );
      return { ok: true };
    });
  }

  @Post('sync/push')
  async push(@Req() req: FastifyRequest, @Body() body: unknown) {
    const v = await this.sessions.security.verifyCashier(req);
    const input = parse(pushRequest, body);
    if (input.deviceId !== v.did) throw new ForbiddenException();
    const results: { eventId: string; status: PushStatus; message?: string }[] = [];
    let halted = false;
    // Event yang tidak diposting disimpan untuk ditinjau. Bila bukti gagal disimpan, event dikirim ulang.
    const refuse = async (
      e: SyncEvent,
      hash: string,
      status: 'conflict' | 'rejected',
      message: string,
    ) => {
      try {
        await this.sessions.transaction(async (db) => {
          await selectTenant(db, v.tid);
          await db.query(
            `INSERT INTO sync.conflicts(tenant_id,event_id,device_id,type,payload_hash,payload,message)
 VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
            [v.tid, e.eventId, v.did, e.type, hash, JSON.stringify(e.payload), message],
          );
        });
        results.push({ eventId: e.eventId, status, message });
      } catch {
        results.push({ eventId: e.eventId, status: 'retry' });
        halted = true;
      }
    };
    for (const e of [...input.events].sort((a, b) => a.deviceSeq - b.deviceSeq)) {
      // Urutan perangkat dijaga: setelah satu event ditunda, sisanya ikut ditunda.
      if (halted) {
        results.push({ eventId: e.eventId, status: 'retry' });
        continue;
      }
      const hash = createHash('sha256').update(canonicalJson(e.payload)).digest('hex');
      if (hash !== e.payloadHash) {
        await refuse(e, hash, 'rejected', 'payloadHash tidak cocok.');
        continue;
      }
      try {
        const status = await this.sessions.transaction(async (db): Promise<PushStatus> => {
          const ctx = await scope(db, v, true);
          // Push bersamaan untuk event yang sama menunggu, lalu melihat kunci idempotensi.
          await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,3))', [
            v.tid + e.eventId,
          ]);
          const [seen] = await db.query<{ payload_hash: string }[]>(
            'SELECT payload_hash FROM sync.idempotency_keys WHERE event_id=$1',
            [e.eventId],
          );
          if (seen && seen.payload_hash === hash) return 'duplicate';
          if (seen) {
            // Bukti konflik disimpan sekali per isi berbeda, tanpa menimpa event pertama.
            await db.query(
              `INSERT INTO sync.conflicts(tenant_id,event_id,device_id,type,payload_hash,payload)
 VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
              [ctx.tid, e.eventId, v.did, e.type, hash, JSON.stringify(e.payload)],
            );
            return 'conflict';
          }
          const cutoff = await restrictedSince(db, v.did);
          if (cutoff !== null && Date.parse(e.occurredAt) >= cutoff) throw new ForbiddenException();
          if (
            e.type === 'sales.order.completed' &&
            !(await periodOpen(db, ctx.tid, e.businessDate))
          ) {
            await db.query(
              'INSERT INTO accounting.late_receipts VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
              [ctx.tid, e.eventId, ctx.oid, e.businessDate, e],
            );
            await db.query(
              "INSERT INTO sync.idempotency_keys(tenant_id,event_id,device_id,type,payload_hash,status,payload) VALUES($1,$2,$3,$4,$5,'conflict',$6)",
              [ctx.tid, e.eventId, v.did, e.type, hash, JSON.stringify(e.payload)],
            );
            return 'conflict';
          }
          if (e.dependsOn.length) {
            // Induk yang ditolak tidak akan pernah diterima. Menunggunya menahan seluruh antrean.
            const refused = await db.query<unknown[]>(
              `SELECT 1 FROM sync.conflicts c WHERE c.event_id=ANY($1::uuid[])
 AND NOT EXISTS(SELECT 1 FROM sync.idempotency_keys k WHERE k.event_id=c.event_id) LIMIT 1`,
              [e.dependsOn],
            );
            if (refused.length)
              throw new DomainError('SYNC_PARENT_REFUSED', 'Bergantung pada event yang ditolak.');
          }
          const shift = shiftOf(e);
          if (e.type !== 'shift.opened' && shift && !(await shiftExists(db, shift))) return 'retry';
          if (e.dependsOn.length) {
            const [{ n } = { n: 0 }] = await db.query<{ n: number }[]>(
              'SELECT count(*)::int n FROM sync.idempotency_keys WHERE event_id=ANY($1::uuid[])',
              [e.dependsOn],
            );
            if (n < e.dependsOn.length) return 'retry';
          }
          if (e.type === 'sales.order.completed') {
            const [d] = await db.query<{ provisional: boolean; reserved_until: Date | null }[]>(
              'SELECT provisional,reserved_until FROM identity.devices WHERE id=$1 FOR UPDATE',
              [v.did],
            );
            if (d?.provisional) {
              if (!d.reserved_until || Date.parse(e.occurredAt) > d.reserved_until.getTime())
                throw new ForbiddenException('Periksa kuota perangkat.');
              await db.query(
                'UPDATE identity.devices SET provisional=false,reserved_until=NULL WHERE id=$1',
                [v.did],
              );
            }
          }
          await apply(db, ctx, e);
          await db.query(
            `INSERT INTO sync.idempotency_keys(tenant_id,event_id,device_id,type,payload_hash,status,payload)
 VALUES($1,$2,$3,$4,$5,'accepted',$6)`,
            [ctx.tid, e.eventId, v.did, e.type, hash, JSON.stringify(e.payload)],
          );
          return 'accepted';
        });
        results.push({ eventId: e.eventId, status });
        if (status === 'retry') halted = true;
      } catch (err) {
        if (err instanceof AppError && err.code === 'FNB_OPEN') {
          // Dapat diselesaikan kasir: antrean menunggu tagihan meja lunas atau dibatalkan.
          results.push({ eventId: e.eventId, status: 'retry', message: err.message });
          halted = true;
        } else if (
          err instanceof AppError &&
          !['infrastructure', 'external_service'].includes(err.kind)
        ) {
          await refuse(e, hash, err.kind === 'conflict' ? 'conflict' : 'rejected', err.message);
        } else if (err instanceof HttpException && err.getStatus() === 403) {
          await refuse(e, hash, 'rejected', 'Akses kasir ditolak.');
        } else if ((err as { code?: string }).code === '23505') {
          await refuse(e, hash, 'conflict', 'Data sudah ada dengan isi berbeda.');
        } else {
          results.push({ eventId: e.eventId, status: 'retry' });
          halted = true;
        }
      }
    }
    return { events: results };
  }

  @Get('sales/:outlet')
  day(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Query('date') date?: string) {
    const oid = parse(z.uuid(), outlet);
    const day = parse(z.iso.date(), date);
    return this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (!a?.outlets.includes(oid) || !(a.is_owner || a.permissions.includes('products.update')))
        throw new ForbiddenException();
      return salesDay(actor.db, oid, day, a.is_owner || a.permissions.includes('reports.profit'));
    });
  }

  @Get('sales/:outlet/orders/:id')
  order(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Param('id') id: string) {
    const oid = parse(z.uuid(), outlet);
    const order = parse(z.uuid(), id);
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (!a?.outlets.includes(oid) || !(a.is_owner || a.permissions.includes('products.update')))
        throw new ForbiddenException();
      const detail = await orderDetail(actor.db, oid, order);
      if (!detail) throw new NotFoundException();
      return detail;
    });
  }

  @Get('sales/:outlet/devices')
  devices(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    const oid = parse(z.uuid(), outlet);
    return this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (!a?.outlets.includes(oid) || !(a.is_owner || a.permissions.includes('products.update')))
        throw new ForbiddenException();
      return devices(actor.db, oid);
    });
  }

  @Get('sales/:outlet/review')
  review(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    const oid = parse(z.uuid(), outlet);
    return this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (
        !a?.outlets.includes(oid) ||
        !(a.is_owner || a.permissions.includes('sales.void.approve'))
      )
        throw new ForbiddenException();
      return reviewQueue(actor.db, oid);
    });
  }

  @Post('sales/reviews')
  reviewed(@Req() req: FastifyRequest, @Body() body: unknown) {
    const input = parse(reviewInput, body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (!a || !(a.is_owner || a.permissions.includes('sales.void.approve')))
        throw new ForbiddenException();
      // Hanya subjek dari outlet yang boleh diakses peninjau.
      const oid = await reviewOutlet(actor.db, input.kind, input.id);
      if (!oid) throw new NotFoundException();
      if (!a.outlets.includes(oid)) throw new ForbiddenException();
      await markReviewed(actor.db, a.id, a.mid, input);
      return { ok: true };
    });
  }

  @Post('sales/shifts/:id/close')
  forceClose(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    const shift = parse(z.uuid(), id);
    const { reason } = parse(z.strictObject({ reason: z.string().trim().min(3).max(250) }), body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      const [row] = await actor.db.query<{ oid: string }[]>(
        'SELECT outlet_id oid FROM sales.shifts WHERE id=$1',
        [shift],
      );
      if (
        !a ||
        !row ||
        !a.outlets.includes(row.oid) ||
        !(a.is_owner || a.permissions.includes('sales.void.approve'))
      )
        throw new ForbiddenException();
      await forceCloseShift(actor.db, shift, a.mid, reason, await drawerExpected(actor.db, shift));
      return { ok: true };
    });
  }

  @Post('sales/shifts/:id/settle')
  settle(@Req() req: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    const shift = parse(z.uuid(), id);
    const input = parse(shiftSettlement, body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      const db = actor.db;
      const [row] = await db.query<{ oid: string }[]>(
        'SELECT outlet_id oid FROM sales.shifts WHERE id=$1',
        [shift],
      );
      if (
        !a ||
        !row ||
        !a.outlets.includes(row.oid) ||
        !(a.is_owner || a.permissions.includes('sales.void.approve'))
      )
        throw new ForbiddenException();
      return settleShift(db, { tid: a.id, mid: a.mid, owner: a.is_owner }, shift, input, {
        expected: (s) => drawerExpected(db, s),
        journal: (source, date, lines) =>
          postEventJournal(db, a.id, source, date, 'cash.variance', lines, row.oid, true),
      });
    });
  }

  @Get('sales/:outlet/promotions')
  listPromos(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (!a?.outlets.includes(outlet) || !a.is_owner) throw new ForbiddenException();
      return promotions(actor.db, outlet);
    });
  }
  @Post('sales/:outlet/promotions')
  savePromo(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (!a?.outlets.includes(outlet) || !a.is_owner) throw new ForbiddenException();
      return savePromotion(actor.db, a.id, outlet, a.mid, parse(promotionInput, body));
    });
  }
  @Post('sales/settings')
  settings(@Req() req: FastifyRequest, @Body() body: unknown) {
    const input = parse(salesSettingsInput, body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (
        !a?.outlets.includes(input.outlet) ||
        !(a.is_owner || a.permissions.includes('products.update'))
      )
        throw new ForbiddenException();
      await saveSettings(actor.db, a.id, input);
      return salesDay(
        actor.db,
        input.outlet,
        (
          await actor.db.query<{ d: string }[]>(
            'SELECT (now() AT TIME ZONE timezone)::date::text d FROM core.tenants',
          )
        )[0]?.d ?? '',
      );
    });
  }
}
