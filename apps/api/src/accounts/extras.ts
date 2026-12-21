import {
  Body,
  Controller,
  Get,
  ForbiddenException,
  HttpException,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { assertEvidence } from '@pos/backend-file-storage';
import {
  currentPolicy,
  pendingDeliveries,
  checkoutExtra,
  saveIncentivePolicy,
  type CheckoutExtra,
} from '@pos/backend-sales';
import { quantitySchema, refundRequest, rupiahSchema, syncEvent } from '@pos/contracts';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { scope, hooks, refundHooks } from './sales.js';
import { parse } from './security.js';
import { Sessions } from './sessions.js';
import { cashier, checkPin } from './terminals.js';

const id = z.uuid().toLowerCase();
const text = z.string().trim().min(1).max(250);
const policy = z.strictObject({
  enabled: z.boolean(),
  limit: rupiahSchema.optional(),
  percent: z
    .string()
    .regex(/^(?:100|(?:0|[1-9]\d?)(?:\.\d{1,4})?)$/)
    .optional(),
  requireSupervisor: z.boolean(),
});
const sale = syncEvent.options.find(
  (option) => option.shape.type.value === 'sales.order.completed',
);
if (!sale) throw new Error('Kontrak penjualan tidak ditemukan.');
const request = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('prepay'), sale }),
  z.strictObject({
    type: z.literal('deliver'),
    order: id,
    delivery: z.strictObject({
      id,
      lineId: id,
      locationId: z.literal('store'),
      quantity: quantitySchema,
    }),
  }),
  z.strictObject({ type: z.literal('exchange'), sale, original: refundRequest }),
  z.strictObject({
    type: z.literal('incentive'),
    sale,
    organization: z.boolean(),
    payout: z.strictObject({
      id,
      recipient: text,
      reason: text,
      proofId: id,
      method: z.enum(['cash', 'bank']),
      amount: rupiahSchema,
      organizationApprovalId: id.optional(),
    }),
    supervisor: z.strictObject({ code: text, pin: z.string().regex(/^\d{6}$/) }).optional(),
  }),
]);

@Controller()
export class ExtrasController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get('sales/:outlet/incentive-policy')
  readPolicy(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (!a?.is_owner || !a.outlets.includes(outlet)) throw new ForbiddenException();
      return currentPolicy(actor.db, outlet);
    });
  }
  @Get('identity/cashier/checkout')
  async options(@Req() req: FastifyRequest) {
    const auth = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      const ctx = await scope(db, auth);
      if (!ctx.permissions.includes('sales.create')) throw new ForbiddenException();
      const services = ctx.permissions.includes('sales.incidental')
        ? await db.query<
            { variant: string; unit: string; name: string; code: string; sku: string }[]
          >(
            `SELECT v.id variant,u.id unit,p.name,u.code,v.sku FROM catalog.products p JOIN catalog.product_variants v ON v.product_id=p.id JOIN catalog.units u ON u.id=v.base_unit_id WHERE p.product_type='service' AND p.is_active AND v.is_active AND p.is_sellable AND NOT p.is_stock_tracked ORDER BY p.name`,
          )
        : [];
      return {
        services,
        incidental: ctx.permissions.includes('sales.incidental'),
        incentive: ctx.permissions.includes('sales.incentive')
          ? await currentPolicy(db, ctx.oid)
          : null,
        deliveries: await pendingDeliveries(db, ctx.oid),
      };
    });
  }
  @Post('sales/:outlet/incentive-policy')
  policy(@Req() req: FastifyRequest, @Param('outlet') outlet: string, @Body() body: unknown) {
    const oid = parse(id, outlet);
    const input = parse(policy, body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = actor.context.active;
      if (!a?.is_owner || !a.outlets.includes(oid) || !a.permissions.length)
        throw new ForbiddenException();
      await saveIncentivePolicy(actor.db, a.id, oid, a.mid, {
        enabled: input.enabled,
        requireSupervisor: input.requireSupervisor,
        ...(input.limit ? { limit: input.limit } : {}),
        ...(input.percent ? { percent: input.percent } : {}),
      });
      return input;
    });
  }
  @Post('identity/cashier/checkout')
  async checkout(@Req() req: FastifyRequest, @Body() body: unknown) {
    const input = parse(request, body);
    const auth = await this.sessions.security.verifyCashier(req);
    const result = await this.sessions.transaction(async (db) => {
      const ctx = await scope(db, auth);
      const submit = (c: CheckoutExtra) =>
        checkoutExtra(db, ctx, c, hooks(db, ctx), refundHooks(db, ctx));
      if (input.type === 'deliver') return { value: await submit(input) };
      const sale = input.sale;
      if (sale.type !== 'sales.order.completed') throw new ForbiddenException();
      if (input.type === 'exchange')
        return { value: await submit({ type: 'exchange', sale, original: input.original }) };
      if (input.type === 'prepay') return { value: await submit({ type: 'prepay', sale }) };
      if (!ctx.permissions.includes('sales.incentive')) throw new ForbiddenException();
      const { organizationApprovalId, ...payout } = input.payout;
      await assertEvidence(db, ctx.tid, ctx.mid, payout.proofId);
      if (input.organization) {
        if (!organizationApprovalId || organizationApprovalId === payout.proofId)
          throw new ForbiddenException();
        await assertEvidence(db, ctx.tid, ctx.mid, organizationApprovalId);
      }
      let approval = {};
      if (input.supervisor) {
        const verified = await checkPin(db, input.supervisor.code, input.supervisor.pin, ctx.oid);
        if ('error' in verified) return verified;
        const approver = await cashier(db, verified.mid, ctx.oid);
        if (verified.mid === ctx.mid || !approver.permissions.includes('sales.price.approve'))
          throw new ForbiddenException();
        approval = { supervisorApprovalId: verified.mid };
      }
      return {
        value: await submit({
          type: 'incentive',
          sale,
          organization: input.organization,
          payout: {
            ...payout,
            ...approval,
            ...(input.organization && organizationApprovalId ? { organizationApprovalId } : {}),
          },
        }),
      };
    });
    if ('error' in result) throw new HttpException('Periksa kode dan PIN.', result.error);
    return result.value;
  }
}
