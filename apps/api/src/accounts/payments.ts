import { cashier, checkPin } from './terminals.js';
import { importCommand, statementFile } from './statements.js';
import {
  Body,
  Controller,
  ConflictException,
  ForbiddenException,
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
import {
  addCustomer,
  archiveCustomer,
  changeLimit,
  customers,
  lockCustomer,
  normalizePhone,
} from '@pos/backend-customer';
import { postEventJournal } from '@pos/backend-accounting';
import { recordDrawer } from '@pos/backend-cash-management';
import { assertEvidence, paymentEvidenceUrl } from '@pos/backend-file-storage';
import {
  paymentCommandSchema,
  readPayments,
  readCashierMethods,
  qrisIssuanceAllowed,
  runPayment,
  type PaymentActor,
  type PaymentCommand,
} from '@pos/backend-payment';
import {
  customerBalances,
  collect,
  debt,
  invoices,
  lockInvoice,
  type SalesContext,
} from '@pos/backend-sales';
import { rupiahSchema } from '@pos/contracts';
import { scope } from './scope.js';
import { hashPassword } from '@pos/backend-identity';
import { qrStorage, previewMerchant, paymentPin } from './merchant.js';
import { parse, strongPin } from './security.js';
import { Sessions, audit, type Actor } from './sessions.js';

const id = z.uuid().toLowerCase();
const profile = z.strictObject({
  id,
  name: z.string().trim().min(1).max(120),
  phone: z
    .string()
    .max(30)
    .refine((value) => {
      try {
        normalizePhone(value);
        return true;
      } catch {
        return false;
      }
    })
    .optional(),
});
const search = z.string().trim().max(120).default('');
const command = z.strictObject({
  supervisor: z
    .strictObject({ code: z.string().trim().min(1).max(32), pin: z.string().regex(/^\d{6}$/) })
    .optional(),
  command: paymentCommandSchema,
  pin: z
    .string()
    .regex(/^\d{6}$/)
    .optional(),
});
function active(actor: Actor, outlet: string) {
  const a = actor.context.active;
  if (!a?.outlets.includes(outlet) || !a.permissions.length) throw new ForbiddenException();
  return a;
}
async function directory(db: EntityManager, tid: string, oid: string, q: string) {
  const rows = await customers(db, tid, q);
  const balances = await customerBalances(db, tid);
  const bills = await invoices(db, tid, oid);
  const grouped = new Map<string, typeof bills>();
  for (const bill of bills)
    if (bill.customer) {
      const group = grouped.get(bill.customer) ?? [];
      group.push(bill);
      grouped.set(bill.customer, group);
    }
  return rows.map((row) => {
    const open = grouped.get(row.id) ?? [];
    return {
      ...row,
      invoices: open,
      balance: balances.get(row.id) ?? '0',
    };
  });
}
export async function execute(
  db: EntityManager,
  tid: string,
  actor: PaymentActor,
  c: PaymentCommand,
) {
  if ('evidence' in c && c.evidence) await assertEvidence(db, tid, actor.id, c.evidence);
  return runPayment(db, tid, actor, c, {
    protectQris: (payload, method, version) =>
      qrStorage(tid, actor.outlet).protectQris(payload, method, version),
    lockOrder: (order) => lockInvoice(db, tid, actor.outlet, order),
    allocate: (key, order, amount) => collect(db, tid, actor.outlet, key, order, amount),
    reverse: (key, order, amount) => collect(db, tid, actor.outlet, key, order, '-' + amount),
    async checkCustomer(customer) {
      if (!(await lockCustomer(db, tid, customer)))
        throw new ConflictException('Pelanggan tidak aktif.');
    },
    async journal(source, date, kind, lines) {
      if (!(await postEventJournal(db, tid, source, date, 'payment.' + kind, lines, actor.outlet)))
        throw new ConflictException('Periode sudah ditutup.');
    },
  });
}

@Controller()
export class PaymentsController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  private async cashier<T>(
    req: FastifyRequest,
    work: (db: EntityManager, ctx: SalesContext) => Promise<T>,
    sync = false,
  ) {
    const v = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, v, sync);
      if (!ctx.permissions.includes('payments.receive')) throw new ForbiddenException();
      return work(db, ctx);
    });
  }
  @Get('identity/cashier/customers')
  list(@Req() req: FastifyRequest, @Query('q') q?: string) {
    return this.cashier(req, (db, ctx) => directory(db, ctx.tid, ctx.oid, parse(search, q)));
  }
  @Post('identity/cashier/customers')
  create(@Req() req: FastifyRequest, @Body() body: unknown) {
    const input = parse(profile, body);
    return this.cashier(
      req,
      async (db, ctx) => {
        if (!(await addCustomer(db, ctx.tid, ctx.mid, input)))
          throw new ConflictException('ID pelanggan sudah digunakan.');
        return { id: input.id };
      },
      true,
    );
  }
  @Get('customers/:outlet')
  web(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Query('q') q?: string) {
    return this.sessions.authenticated(req, (actor) => {
      const a = active(actor, parse(id, outlet));
      if (!a.permissions.includes('payments.receive') && !a.permissions.includes('customers.limit'))
        throw new ForbiddenException();
      return directory(actor.db, a.id, outlet, parse(search, q));
    });
  }
  @Get('customers/:outlet/:customer/payments')
  statementsForCustomer(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Param('customer') customer: string,
  ) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = active(actor, parse(id, outlet));
      if (!a.is_owner) throw new ForbiddenException();
      const cid = parse(id, customer);
      const [row] = await actor.db.query<{ balance: string }[]>(
        `SELECT trim_scale(coalesce(sum(e.amount),0))::text balance FROM payment.deposit_entries e JOIN payment.operations o USING(tenant_id,id) WHERE o.outlet_id=$1 AND e.customer_id=$2`,
        [outlet, cid],
      );
      const history = await actor.db.query<
        { date: string; reference: string; kind: string; amount: string }[]
      >(
        `SELECT * FROM (
    SELECT o.created date,coalesce(e.reference,s.receipt,'Kelebihan QRIS') reference,CASE WHEN e.amount>0 THEN 'Deposit masuk' ELSE 'Pakai deposit' END kind,trim_scale(e.amount)::text amount
    FROM payment.deposit_entries e JOIN payment.operations o USING(tenant_id,id) LEFT JOIN sales.orders s ON s.id::text=o.command->>'order' WHERE e.customer_id=$2 AND o.outlet_id=$1
    UNION ALL SELECT c.created_at,s.receipt,'Pelunasan',trim_scale(c.amount)::text FROM sales.collections c JOIN sales.receivables r ON r.order_id=c.order_id JOIN sales.orders s ON s.id=c.order_id WHERE r.customer_id=$2 AND s.outlet_id=$1 AND NOT EXISTS(SELECT 1 FROM payment.deposit_entries e WHERE e.id=c.id)
    ) h ORDER BY date DESC LIMIT 100`,
        [outlet, cid],
      );
      return { balance: row?.balance ?? '0', history };
    });
  }
  @Post('customers/:outlet')
  update(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    const input = parse(
      z.discriminatedUnion('type', [
        profile.extend({ type: z.literal('create') }),
        z.strictObject({ type: z.literal('archive'), id }),
        z.strictObject({ type: z.literal('limit'), id, amount: rupiahSchema }),
      ]),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const a = active(actor, parse(id, outlet));
      if (!a.permissions.includes(input.type === 'create' ? 'payments.receive' : 'customers.limit'))
        throw new ForbiddenException();
      const db = actor.db;
      if (input.type === 'archive') {
        if (!a.is_owner) throw new ForbiddenException();
      }
      const ok =
        input.type === 'create'
          ? await addCustomer(db, a.id, a.mid, input)
          : input.type === 'limit'
            ? await changeLimit(db, a.id, a.mid, input.id, input.amount)
            : await archiveCustomer(
                db,
                a.id,
                input.id,
                async () =>
                  (await debt(db, a.id, input.id)) !== '0' ||
                  (
                    await db.query<unknown[]>(
                      'SELECT 1 FROM payment.deposit_entries WHERE tenant_id=$1 AND customer_id=$2 HAVING coalesce(sum(amount),0)>0',
                      [a.id, input.id],
                    )
                  ).length > 0,
              );
      if (!ok) throw new ConflictException('Periksa identitas pelanggan dan sisa piutang.');
      if (input.type === 'archive') {
        await db.query(
          "INSERT INTO audit.activity(tenant_id,actor,device,action,source,detail,reason,outlet) VALUES($1,$2,'Web','Anonimisasi',$3,'Profil pelanggan','Penghapusan profil',$4)",
          [a.id, a.mid, input.id, outlet],
        );
      }
      return { id: input.id };
    });
  }
  @Post('payments/:outlet/preview')
  preview(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    const { payload } = parse(z.strictObject({ payload: z.string().min(1).max(2048) }), body);
    return this.sessions.authenticated(req, (actor) => {
      if (!active(actor, parse(id, outlet)).is_owner) throw new ForbiddenException();
      return Promise.resolve(previewMerchant(payload));
    });
  }
  @Post('payments/:outlet/pin')
  enroll(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    const digits = z.string().regex(/^\d{6}$/);
    const input = parse(
      z.strictObject({ pin: digits, otp: digits, replace: z.boolean().default(false) }),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const a = active(actor, parse(id, outlet));
      if (!a.is_owner) throw new ForbiddenException();
      strongPin(input.pin);
      await this.sessions.security.consume(actor.context.profile.email, input.otp);
      const rows = await actor.db.query<unknown[]>(
        'INSERT INTO payment.owner_pins(tenant_id,actor,pin_hash) VALUES($1,$2,$3) ON CONFLICT(tenant_id,actor) DO UPDATE SET pin_hash=excluded.pin_hash,attempts=0,locked_until=NULL WHERE $4 RETURNING actor',
        [a.id, a.mid, await hashPassword(input.pin), input.replace],
      );
      if (!rows.length) throw new ConflictException('PIN sudah diatur.');
      if (input.replace) await audit(actor.db, 'payment.pin_reset', actor.uid, a.id, a.mid);
      return { ok: true };
    });
  }
  @Get('payments/:outlet/verification')
  verifyList(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    return this.sessions.authenticated(req, (actor) => {
      const a = active(actor, parse(id, outlet));
      if (!a.is_owner && !(a.roles.includes('Admin') && a.permissions.includes('payments.verify')))
        throw new ForbiddenException();
      return actor.db.query<Record<string, unknown>[]>(
        `SELECT r.id,CASE WHEN z.id IS NULL THEN x.payment_id END excess_payment,trim_scale(x.amount)::text excess,o.command->>'expiresAt' expires,o.command->>'paidAt' paid,r.method_id,r.evidence,r.reference,trim_scale(r.amount)::text amount,r.review_reason,m.channel,m.provider,m.account,m.verification,d.accepted,coalesce(s.receipt,'Keranjang batal') receipt,coalesce(u.display_name,'Owner') cashier,o.created FROM payment.reports r
    JOIN payment.method_versions m USING(tenant_id,outlet_id,method_id,version)
    JOIN payment.operations o ON o.id=r.id AND o.tenant_id=r.tenant_id
    LEFT JOIN sales.orders s ON s.id=r.order_id AND s.tenant_id=r.tenant_id
    LEFT JOIN core.tenant_memberships u ON u.id=s.cashier AND u.tenant_id=r.tenant_id
    LEFT JOIN payment.decisions d ON d.tenant_id=r.tenant_id AND d.report_id=r.id
    LEFT JOIN payment.overpayments x ON x.tenant_id=d.tenant_id AND x.payment_id=d.id
    LEFT JOIN payment.resolutions z ON z.tenant_id=x.tenant_id AND z.payment_id=x.payment_id
    WHERE r.tenant_id=$1 AND r.outlet_id=$2 ORDER BY d.accepted IS NULL DESC,o.created DESC`,
        [a.id, outlet],
      );
    });
  }
  @Get('payments/:outlet/evidence/:id')
  evidence(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Param('id') file: string) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = active(actor, parse(id, outlet));
      if (!a.is_owner && !(a.roles.includes('Admin') && a.permissions.includes('payments.verify')))
        throw new ForbiddenException();
      const [ref] = await actor.db.query<unknown[]>(
        'SELECT 1 FROM payment.reports WHERE tenant_id=$1 AND outlet_id=$2 AND evidence=$3',
        [a.id, outlet, parse(id, file)],
      );
      if (!ref) throw new ForbiddenException();
      return paymentEvidenceUrl(actor.db, a.id, file);
    });
  }
  @Get('payments/:outlet')
  payments(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = active(actor, parse(id, outlet));
      if (!a.is_owner && !a.permissions.includes('bank.read')) throw new ForbiddenException();
      const pins = await actor.db.query<unknown[]>(
        'SELECT 1 FROM payment.owner_pins WHERE tenant_id=$1 AND actor=$2',
        [a.id, a.mid],
      );
      return { ...(await readPayments(actor.db, a.id, outlet)), pin_set: pins.length > 0 };
    });
  }
  @Post('payments/:outlet/statements')
  async statements(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Body() body: unknown,
  ) {
    await this.sessions.authenticated(req, (actor) => {
      if (!active(actor, parse(id, outlet)).is_owner) throw new ForbiddenException();
      return Promise.resolve(true);
    });
    return this.submit(req, outlet, { command: await importCommand(parse(statementFile, body)) });
  }
  @Post('payments/:outlet')
  async submit(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    const input = parse(command, body);
    const result = await this.sessions.authenticated(req, async (actor) => {
      const a = active(actor, parse(id, outlet));
      const c = input.command;
      if (
        !a.is_owner &&
        !(
          c.type === 'decide' &&
          a.roles.includes('Admin') &&
          a.permissions.includes('payments.verify')
        )
      )
        throw new ForbiddenException();
      let verified = false;
      if (c.type === 'method' || c.type === 'refund' || c.type === 'resolve') {
        if (!input.pin) throw new ForbiddenException();
        const error = await paymentPin(actor.db, a.id, a.mid, input.pin);
        if (error) return { error };
        verified = true;
      }
      let approverId: string | undefined;
      if (c.type === 'refund' && c.account && input.supervisor) {
        const checked = await checkPin(
          actor.db,
          input.supervisor.code,
          input.supervisor.pin,
          outlet,
        );
        if ('error' in checked) return checked;
        const approver = await cashier(actor.db, checked.mid, outlet);
        if (checked.mid === a.mid || !approver.permissions.includes('sales.refund.approve'))
          throw new ForbiddenException();
        approverId = checked.mid;
      }
      const [day] = await actor.db.query<{ date: string }[]>(
        'SELECT (now() AT TIME ZONE timezone)::date::text date FROM core.tenants WHERE id=$1',
        [a.id],
      );
      if (!day) throw new ForbiddenException();
      return execute(
        actor.db,
        a.id,
        {
          id: a.mid,
          outlet,
          businessDate: day.date,
          owner: a.is_owner,
          verifier: a.permissions.includes('payments.verify'),
          cashier: false,
          pinVerified: verified,
          specialApproval: !!approverId,
          ...(approverId ? { approverId } : {}),
        },
        c,
      );
    });
    if ('error' in result) throw new HttpException('Periksa kode dan PIN.', result.error);
    return result;
  }
  @Get('identity/cashier/payments')
  methods(@Req() req: FastifyRequest) {
    return this.cashier(req, async (db, c) => {
      const rows = await readCashierMethods(db, c.tid, c.oid, c.register);
      const profiles = (process.env.QRIS_ENABLED_PROFILES ?? '').split(',');
      return rows
        .filter((row) => row.channel !== 'qris' || qrisIssuanceAllowed(row.provider, profiles))
        .map(({ qr_cipher, ...row }) => ({
          ...row,
          payload: qr_cipher
            ? qrStorage(c.tid, c.oid).reveal(qr_cipher, row.method_id, row.version)
            : null,
        }));
    });
  }
  @Post('identity/cashier/payments')
  receive(@Req() req: FastifyRequest, @Body() body: unknown) {
    const c = parse(paymentCommandSchema, body);
    if (c.type === 'report' && !c.evidence) throw new ForbiddenException();
    if (!['report', 'decide', 'redeem'].includes(c.type)) throw new ForbiddenException();
    return this.cashier(req, async (db, ctx) => {
      const shift = await currentShift(db, ctx);
      return execute(
        db,
        ctx.tid,
        {
          id: ctx.mid,
          outlet: ctx.oid,
          businessDate: shift.date,
          terminal: ctx.register,
          shift: shift.id,
          owner: false,
          verifier: false,
          cashier: true,
          pinVerified: false,
          specialApproval: false,
        },
        c,
      );
    });
  }
  @Post('identity/cashier/collections')
  receiveCash(@Req() req: FastifyRequest, @Body() body: unknown) {
    const input = parse(
      z.strictObject({
        id,
        customer: id,
        items: z
          .array(z.strictObject({ order: id, amount: rupiahSchema.refine((v) => v !== '0') }))
          .min(1)
          .max(100),
      }),
      body,
    );
    return this.cashier(req, async (db, ctx) => {
      if (!ctx.permissions.includes('cash.record')) throw new ForbiddenException();
      const shift = await currentShift(db, ctx);
      if (!(await lockCustomer(db, ctx.tid, input.customer))) throw new ConflictException();
      const items = input.items.sort((a, b) => a.order.localeCompare(b.order));
      if (new Set(items.map((i) => i.order)).size !== items.length) throw new ConflictException();
      const amount = parse(rupiahSchema, String(items.reduce((n, i) => n + BigInt(i.amount), 0n)));
      const [prior] = await db.query<{ same: boolean }[]>(
        'SELECT payload=$3::jsonb AND actor=$4 AND outlet_id=$5 AS same FROM sales.cash_collections WHERE tenant_id=$1 AND id=$2',
        [ctx.tid, input.id, input, ctx.mid, ctx.oid],
      );
      if (prior) {
        if (!prior.same) throw new ConflictException();
        return { id: input.id, amount };
      }
      await db.query(
        'INSERT INTO sales.cash_collections(tenant_id,id,actor,outlet_id,payload) VALUES($1,$2,$3,$4,$5)',
        [ctx.tid, input.id, ctx.mid, ctx.oid, input],
      );
      for (const item of items) {
        const bill = await lockInvoice(db, ctx.tid, ctx.oid, item.order);
        if (bill.customer !== input.customer) throw new ConflictException('Pelanggan berbeda.');
        await collect(db, ctx.tid, ctx.oid, input.id, item.order, item.amount);
      }
      await recordDrawer(db, ctx.tid, {
        id: input.id,
        shift: shift.id,
        kind: 'in',
        amount,
        actor: ctx.mid,
        businessDate: shift.date,
        reason: 'Pelunasan piutang',
      });
      if (
        !(await postEventJournal(
          db,
          ctx.tid,
          input.id,
          shift.date,
          'sales.collection',
          [{ debit: '1101', credit: '1103', amount }],
          ctx.oid,
        ))
      )
        throw new ConflictException('Periode sudah ditutup.');
      return { id: input.id, amount };
    });
  }
}
async function currentShift(db: EntityManager, ctx: SalesContext) {
  const [row] = await db.query<{ id: string; date: string }[]>(
    "SELECT id,business_date::text date FROM sales.shifts WHERE register_id=$1 AND status='open' AND cashier=$2 FOR UPDATE",
    [ctx.register, ctx.mid],
  );
  if (!row) throw new ConflictException('Buka shift terlebih dahulu.');
  return row;
}
