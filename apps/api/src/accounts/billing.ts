import { timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  ConflictException,
  Inject,
  Param,
  Post,
  Req,
  StreamableFile,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { billingCommand, billingPayment } from '@pos/contracts';
import { billing, invoicePdf, settle } from '@pos/backend-subscription';
import { selectTenant } from '@pos/backend-core';
import { Sessions } from './sessions.js';
import { parse } from './security.js';
@Controller('billing')
export class BillingController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Post()
  manage(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.sessions.authenticated(req, ({ db, context }) => {
      if (!context.active?.is_owner) throw new ForbiddenException();
      return billing(db, parse(billingCommand, body), context.active.mid);
    });
  }
  @Get(':id/pdf')
  pdf(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.sessions.authenticated(req, async ({ db, context }) => {
      if (!context.active?.is_owner) throw new ForbiddenException();
      return new StreamableFile(await invoicePdf(db, parse(z.uuid(), id)), {
        type: 'application/pdf',
        disposition: 'attachment; filename="invoice-' + id + '.pdf"',
      });
    });
  }
  @Post('confirm')
  async confirm(@Req() req: FastifyRequest, @Body() body: unknown) {
    const token = this.sessions.security.billingToken;
    const expected = Buffer.from('Bearer ' + (token ?? '')),
      given = Buffer.from(req.headers.authorization ?? '');
    if (!token || given.length !== expected.length || !timingSafeEqual(expected, given))
      throw new ForbiddenException();
    const input = parse(billingPayment, body);
    try {
      return await this.sessions.transaction(async (db) => {
        await selectTenant(db, input.tenant);
        return settle(db, input);
      });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === '23505')
        throw new ConflictException('ID event atau transaksi pembayaran sudah digunakan.');
      throw error;
    }
  }
}
