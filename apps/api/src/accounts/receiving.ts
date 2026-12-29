import { Body, Controller, ForbiddenException, Get, Inject, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import {
  command,
  document,
  preview,
  receiving,
  type Actor as Buyer,
} from '@pos/backend-purchasing';
import { insertDrawer } from '@pos/backend-cash-management';
import { DomainError } from '@pos/backend-shared-kernel';
import { subscription } from '@pos/backend-subscription';
import { savePurchase } from './purchasing.js';
import { scope } from './scope.js';
import { parse } from './security.js';
import { Sessions } from './sessions.js';

/** Hak yang dibawa izin Barang masuk di kasir. Pembayaran dan persetujuan tetap izin terpisah. */
const included = [
  'suppliers.read',
  'products.view_cost',
  'purchasing.create',
  'purchasing.receive',
];

/** Barang masuk dari aplikasi kasir. Memakai pembukuan pembelian yang sama dengan dashboard. */
@Controller('identity/cashier/purchasing')
export class ReceivingController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}

  @Get()
  read(@Req() req: FastifyRequest) {
    return this.run(req, (db, a) => receiving(db, a));
  }

  @Post('preview')
  quote(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.run(req, async (db, a) => {
      const { total, approval, ack, lines, comparison } = await preview(
        db,
        a,
        parse(document, body),
      );
      return { total, approval, ack, lines, comparison };
    });
  }

  @Post()
  write(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.run(req, async (db, a, register) => {
      const c = parse(command, body);
      if (c.type === 'supplier') {
        const [known] = await db.query<{ same: boolean }[]>(
          `SELECT EXISTS(SELECT 1 FROM purchasing.operations WHERE tenant_id=$1 AND id=$3) same
 FROM purchasing.suppliers WHERE tenant_id=$1 AND id=$2`,
          [a.tid, c.supplier, c.id],
        );
        // Kasir hanya menambah pemasok; mengubah termin dan rekening tetap di dashboard.
        if (known && !known.same) throw new ForbiddenException();
      } else if (c.type !== 'direct' && c.type !== 'receipt') throw new ForbiddenException();
      const { id } = await savePurchase(db, a, c);
      if (c.type === 'direct' && c.pay === 'cash') await payFromDrawer(db, a, register, id);
      return { id };
    });
  }

  private async run<T>(
    req: FastifyRequest,
    work: (db: EntityManager, a: Buyer, register: string) => Promise<T>,
  ) {
    const v = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v);
      if (!ctx.permissions.includes('purchasing.terminal') || !(await subscription(db))?.enabled)
        throw new ForbiddenException();
      const [member] = await db.query<{ owner: boolean }[]>(
        'SELECT is_owner owner FROM core.tenant_memberships WHERE id=$1',
        [ctx.mid],
      );
      return work(
        db,
        {
          tid: ctx.tid,
          mid: ctx.mid,
          oid: ctx.oid,
          owner: !!member?.owner,
          permissions: [...new Set([...ctx.permissions, ...included])],
        },
        ctx.register,
      );
    });
  }
}

/** Jurnal kas sudah dibuat pembelian; laci shift hanya perlu mencatat uang yang keluar. */
async function payFromDrawer(db: EntityManager, a: Buyer, register: string, id: string) {
  const [paid] = await db.query<{ amount: string; number: string; date: string }[]>(
    `SELECT f.amount::text amount,i.number,o.business_date::text date FROM purchasing.funds f
 JOIN purchasing.invoices i ON i.tenant_id=f.tenant_id AND i.id=f.invoice
 JOIN purchasing.operations o ON o.tenant_id=f.tenant_id AND o.id=f.source
 WHERE f.tenant_id=$1 AND f.source=$2 AND f.kind='paid'
 AND NOT EXISTS(SELECT 1 FROM cash_management.drawer_movements d WHERE d.tenant_id=$1 AND d.id=$2)`,
    [a.tid, id],
  );
  if (!paid) return;
  const [shift] = await db.query<{ id: string; date: string }[]>(
    `SELECT id,business_date::text date FROM sales.shifts WHERE register_id=$1 AND status='open' FOR UPDATE`,
    [register],
  );
  if (!shift)
    throw new DomainError(
      'PURCHASE_INVALID',
      'Shift belum tersinkron. Sinkronkan kasir sebelum membayar tunai.',
    );
  await insertDrawer(db, a.tid, {
    id,
    shift: shift.id,
    kind: 'out',
    amount: paid.amount,
    reason: 'Bayar pemasok ' + paid.number,
    actor: a.mid,
    businessDate: shift.date,
  });
}
