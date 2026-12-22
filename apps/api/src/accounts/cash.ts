import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  StreamableFile,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { postEventJournal } from '@pos/backend-accounting';
import { devices } from '@pos/backend-sales';
import {
  assignedCash,
  cashDay,
  cashRequests,
  closeCashDay,
  closedDay,
  decideCash,
  exportCashDay,
  requestCash,
  saveCashPolicy,
  type CashJournal,
  type CashActor,
} from '@pos/backend-cash-management';
import { parse } from './security.js';
import { Sessions } from './sessions.js';

const money = z.string().regex(/^[1-9]\d{0,14}$/);
const label = z.string().trim().min(1).max(120);
const policy = z.strictObject({
  categories: z.array(label).min(1).max(100),
  perTransaction: money,
  daily: money,
  approvalFrom: money,
  proofRequired: z.boolean(),
  drawerLimit: money,
});
const base = { id: z.uuid(), shift: z.uuid(), amount: money, reason: label };
const request = z.discriminatedUnion('kind', [
  z.strictObject({
    ...base,
    kind: z.literal('expense'),
    category: label,
    recipient: label,
    proof: z
      .base64()
      .max(800000)
      .refine((s) => s.startsWith('/9j/') || s.startsWith('iVBORw0KGgo'))
      .optional(),
  }),
  z.strictObject({ ...base, kind: z.literal('deposit') }),
]);

function journal(db: EntityManager, tid: string, oid: string): CashJournal {
  return async (source, date, kind, amount) => {
    if (kind === 'deposit')
      await db.query(
        "INSERT INTO accounting.accounts(tenant_id,code,name) VALUES($1,'1105','Brankas') ON CONFLICT DO NOTHING",
        [tid],
      );
    return postEventJournal(
      db,
      tid,
      source,
      date,
      'cash.' + kind,
      [{ debit: kind === 'deposit' ? '1105' : '6101', credit: '1101', amount }],
      oid,
    );
  };
}

@Controller('cash/:outlet')
export class CashController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  private run<T>(
    req: FastifyRequest,
    outlet: string,
    access: 'owner' | 'cash.record' | 'cash.deposit' | 'cash.close',
    work: (db: EntityManager, a: CashActor) => Promise<T>,
  ) {
    const oid = parse(z.uuid(), outlet);
    return this.sessions.authenticated(req, async ({ db, context }) => {
      const a = context.active;
      if (
        !a?.outlets.includes(oid) ||
        (!a.is_owner &&
          (access === 'owner' ||
            !a.permissions.includes(access) ||
            (access === 'cash.close' && !a.roles.includes('Admin'))))
      )
        throw new ForbiddenException();
      return work(db, { tid: a.id, oid, mid: a.mid, owner: a.is_owner });
    });
  }

  @Post('policy')
  policy(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    return this.run(req, outlet, 'owner', (db, a) => saveCashPolicy(db, a, parse(policy, body)));
  }

  @Get('assigned')
  assigned(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Query('date') date: string,
  ) {
    return this.run(req, outlet, 'cash.record', (db, a) =>
      assignedCash(db, a, parse(z.iso.date(), date)),
    );
  }

  @Post('requests')
  submit(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    const input = parse(request, body);
    return this.run(
      req,
      outlet,
      input.kind === 'deposit' ? 'cash.deposit' : 'cash.record',
      (db, a) => requestCash(db, a, input, journal(db, a.tid, a.oid)),
    );
  }

  @Get('requests')
  requests(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Query('date') date: string,
  ) {
    return this.run(req, outlet, 'owner', (db, a) =>
      cashRequests(db, a.oid, parse(z.iso.date(), date)),
    );
  }

  @Post('requests/:id')
  decide(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const { accept, reason } = parse(z.strictObject({ accept: z.boolean(), reason: label }), body);
    return this.run(req, outlet, 'owner', (db, a) =>
      decideCash(db, a, parse(z.uuid(), id), accept, reason, journal(db, a.tid, a.oid)),
    );
  }

  @Get('day')
  preview(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Query('date') date: string,
  ) {
    return this.run(req, outlet, 'cash.close', async (db, a) =>
      cashDay(db, a.oid, parse(z.iso.date(), date), await devices(db, a.oid)),
    );
  }

  @Post('closings')
  close(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    const { date } = parse(z.strictObject({ date: z.iso.date() }), body);
    return this.run(req, outlet, 'cash.close', async (db, a) =>
      closeCashDay(db, a, await cashDay(db, a.oid, date, await devices(db, a.oid))),
    );
  }

  @Get('closings/:id/:format')
  async download(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Param('id') id: string,
    @Param('format') format: string,
  ) {
    const extension = parse(z.enum(['pdf', 'xlsx']), format);
    const report = await this.run(req, outlet, 'cash.close', (db, a) =>
      closedDay(db, a.oid, parse(z.uuid(), id)),
    );
    return new StreamableFile(await exportCashDay(report, extension), {
      type:
        extension === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: 'attachment; filename="kas-' + report.date + '.' + extension + '"',
    });
  }
}
