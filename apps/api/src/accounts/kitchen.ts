import {
  Controller,
  Body,
  Param,
  Get,
  Post,
  Inject,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { kitchenCommand, type KitchenCommand } from '@pos/contracts';
import { execute, view, check, cart } from '@pos/backend-fnb';
import { completeSale, type SalesContext } from '@pos/backend-sales';
import type { Operator } from '@pos/backend-inventory';
import { postEventJournal } from '@pos/backend-accounting';
import type { EntityManager } from 'typeorm';
import { Sessions } from './sessions.js';
import { parse } from './security.js';
import { scope, hooks } from './sales.js';
import { subscription } from '@pos/backend-subscription';
import { kitchenStock } from './kitchen-stock.js';

async function handle(db: EntityManager, a: Operator, c: KitchenCommand, ctx?: SalesContext) {
  const { tid, oid } = a;
  if (c.type === 'batch' && (await subscription(db))?.plan === 'Lite')
    throw new ForbiddenException('Produksi batch memerlukan Starter atau lebih tinggi.');
  await execute(
    db,
    a,
    c,
    {
      stock: kitchenStock(db, a),
      async overhead(id, date, amount) {
        check(
          await postEventJournal(
            db,
            tid,
            id,
            date,
            'production.overhead',
            [{ debit: '6101', credit: '2105', amount: String(amount) }],
            oid,
          ),
          'Periode terkunci.',
        );
      },
      async pay(b, date, id, amount, final, change) {
        if (!ctx || !ctx.permissions.includes('payments.receive')) throw new ForbiddenException();
        const h = hooks(db, ctx);
        await h.drawer({
          id,
          shift: b.shift,
          kind: 'sale',
          amount: String(amount),
          reason: b.receipt ?? b.id,
          businessDate: date,
        });
        check(
          await h.journal(id, date, 'fnb.deposit', [
            { debit: '1101', credit: '2202', amount: String(amount) },
          ]),
          'Periode terkunci.',
        );
        if (!final) return;
        const items = cart(b);
        let seq = 0;
        await completeSale(
          db,
          ctx,
          {
            type: 'sales.order.completed',
            eventId: id,
            deviceSeq: 1,
            dependsOn: [],
            businessDate: date,
            occurredAt: new Date().toISOString(),
            payloadHash: '0'.repeat(64),
            payload: {
              ...items,
              id: b.id,
              shift: b.shift,
              receipt: b.receipt ?? '',
              cashier: ctx.mid,
              payment: { tendered: String(b.total + change), change: String(change) },
            },
          },
          {
            ...h,
            price: () => {
              const line = items.lines[seq++];
              return Promise.resolve(line ? { price: line.price, factor: '1' } : null);
            },
            stock: () => Promise.resolve([]),
            drawer: () => Promise.resolve(),
            journal: (source, d, kind, lines) =>
              h.journal(
                source,
                d,
                kind,
                lines.map((l) => ({ ...l, debit: '2202' })),
              ),
          },
        );
      },
    },
    ctx?.register,
  );
  if (c.type === 'pay') {
    const [row] = await db.query<{ receipt: string | null }[]>(
      "SELECT body->>'receipt' receipt FROM fnb.bills WHERE outlet_id=$1 AND id=$2",
      [oid, c.bill],
    );
    if (row?.receipt) return { id: c.id, receipt: row.receipt };
  }
  return { id: c.id };
}
@Controller()
export class KitchenController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get('fnb/:outlet')
  read(@Req() req: FastifyRequest, @Param('outlet') oid: string) {
    return this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (!a?.outlets.includes(oid) || !a.permissions.includes('products.view_cost'))
        throw new ForbiddenException();
      return view(actor.db, oid, true);
    });
  }
  @Post('fnb/:outlet')
  manage(@Req() req: FastifyRequest, @Param('outlet') oid: string, @Body() body: unknown) {
    const c = parse(kitchenCommand, body);
    return this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (
        !a?.outlets.includes(oid) ||
        !a.permissions.includes('products.view_cost') ||
        !['recipe', 'table', 'batch'].includes(c.type) ||
        !a.permissions.includes(c.type === 'batch' ? 'inventory.adjust' : 'products.update')
      )
        throw new ForbiddenException();
      return handle(
        actor.db,
        { tid: a.id, oid, mid: a.mid, permissions: a.permissions, owner: a.is_owner },
        c,
      );
    });
  }
  @Get('identity/cashier/fnb')
  async list(@Req() req: FastifyRequest) {
    const v = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      const a = await scope(db, v);
      if (!a.permissions.includes('sales.create')) throw new ForbiddenException();
      return view(db, a.oid, false);
    });
  }
  @Post('identity/cashier/fnb')
  async sell(@Req() req: FastifyRequest, @Body() body: unknown) {
    const v = await this.sessions.security.verifyCashier(req),
      c = parse(kitchenCommand, body);
    return this.sessions.transaction(async (db) => {
      const a = await scope(db, v);
      if (!a.permissions.includes('sales.create') || ['recipe', 'table', 'batch'].includes(c.type))
        throw new ForbiddenException();
      if (c.type === 'pay') {
        const [device] = await db.query<{ provisional: boolean; reserved: boolean }[]>(
          'SELECT provisional,reserved_until>now() reserved FROM identity.devices WHERE id=$1 FOR UPDATE',
          [a.did],
        );
        if (device?.provisional) {
          if (!device.reserved) throw new ForbiddenException('Periksa kuota perangkat.');
          await db.query(
            'UPDATE identity.devices SET provisional=false,reserved_until=NULL WHERE id=$1',
            [a.did],
          );
        }
      }
      return handle(db, { ...a, owner: false }, c, a);
    });
  }
}
