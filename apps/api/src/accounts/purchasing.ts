import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import {
  command,
  document,
  executePurchase,
  dashboard,
  preview,
  permit,
  type Actor as Buyer,
} from '@pos/backend-purchasing';
import { applyStock, type Seed } from '@pos/backend-inventory';
import { markVariantUsed } from '@pos/backend-catalog';
import { postEventJournal } from '@pos/backend-accounting';
import { assertEvidence, paymentEvidenceUrl } from '@pos/backend-file-storage';
import { DomainError } from '@pos/backend-shared-kernel';
import { parse } from './security.js';
import { assertOpenSince, recostStock } from './stock.js';
import { Sessions, type Actor } from './sessions.js';

function buyer(actor: Actor, outlet: string): Buyer {
  const a = actor.context.active;
  const oid = parse(z.uuid(), outlet);
  if (!a?.outlets.includes(oid)) throw new ForbiddenException();
  const user = { tid: a.id, mid: a.mid, oid, owner: a.is_owner, permissions: a.permissions };
  permit(user, 'suppliers.read');
  permit(user, 'products.view_cost');
  return user;
}
/** Bukukan perintah pembelian beserta stok, jurnal dan koreksi HPP dalam satu transaksi. */
export async function savePurchase(db: EntityManager, a: Buyer, body: unknown) {
  const [row] = await db.query<{ date: string }[]>(
    'SELECT (now() AT TIME ZONE timezone)::date::text date FROM core.tenants WHERE id=$1',
    [a.tid],
  );
  if (!row) throw new ForbiddenException();
  const c = parse(command, body);
  const received = 'received' in c ? c.received : undefined;
  const date = received ?? row.date;
  if (date > row.date)
    throw new DomainError('PURCHASE_INVALID', 'Tanggal terima tidak boleh setelah hari ini.');
  const past = date < row.date;
  if (past) await assertOpenSince(db, a.tid, date);
  const seeds: Seed[] = [];
  const result = await executePurchase(db, a, c, date, {
    file: (id) => assertEvidence(db, a.tid, a.mid, id, 'purchasing'),
    journal: (source, kind, lines) => postEventJournal(db, a.tid, source, date, kind, lines, a.oid),
    stock: async (action) => {
      // The purchase journal clears the invoice/receipt accounts in this same transaction.
      const { covered } = await applyStock(
        db,
        a,
        [action],
        (id) => markVariantUsed(db, id),
        () => Promise.resolve(true),
        { businessDate: date },
      );
      seeds.push(...(past ? [{ variant: action.variant, from: date }] : []), ...covered);
      const [movement] = await db.query<{ amount: string }[]>(
        'SELECT amount FROM inventory.stock_movements WHERE tenant_id=$1 AND id=$2',
        [a.tid, action.requestId],
      );
      if (!movement) throw new Error('Mutasi pembelian tidak tercatat.');
      await db.query('INSERT INTO purchasing.movement_links VALUES($1,$2,$3)', [
        a.tid,
        action.requestId,
        c.id,
      ]);
      return movement.amount;
    },
  });
  const reason = 'number' in c ? 'Penerimaan ' + c.number : 'Penerimaan barang';
  const { count, cost } = await recostStock(db, a, seeds, reason);
  return { ...result, corrections: { count, cogs: cost } };
}
@Controller('purchasing/:outlet')
export class PurchasingController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get()
  read(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    return this.sessions.authenticated(req, (actor) => dashboard(actor.db, buyer(actor, outlet)));
  }
  @Post('preview')
  quote(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    return this.sessions.authenticated(req, (actor) =>
      preview(actor.db, buyer(actor, outlet), parse(document, body)),
    );
  }
  @Get('files/:file')
  file(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Param('file') file: string) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = buyer(actor, outlet),
        id = parse(z.uuid(), file);
      const [found] = await actor.db.query<unknown[]>(
        "SELECT 1 FROM purchasing.operations WHERE tenant_id=$1 AND outlet_id=$2 AND $3 IN (command->>'invoiceFile',command->>'deliveryFile',command->>'proof')",
        [a.tid, a.oid, id],
      );
      if (!found) throw new ForbiddenException();
      return paymentEvidenceUrl(actor.db, a.tid, id, 'purchasing');
    });
  }
  @Post()
  write(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = buyer(actor, outlet);
      return savePurchase(actor.db, a, body);
    });
  }
}
