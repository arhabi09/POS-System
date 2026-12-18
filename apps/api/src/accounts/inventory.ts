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
import { stockCommand, type StockAction } from '@pos/contracts';
import { applyStock, inventory, stockCard, type Operator } from '@pos/backend-inventory';
import { markVariantUsed } from '@pos/backend-catalog';
import { postStockJournal } from '@pos/backend-accounting';
import { parse } from './security.js';
import { Sessions, type Actor } from './sessions.js';

function operator(actor: Actor, oid: string): Operator {
  const a = actor.context.active;
  if (!a?.outlets.includes(oid)) throw new ForbiddenException();
  return { tid: a.id, mid: a.mid, owner: a.is_owner, permissions: a.permissions, oid };
}
export function submitStock(db: EntityManager, user: Operator, actions: StockAction[]) {
  return applyStock(
    db,
    user,
    actions,
    (id) => markVariantUsed(db, id),
    (id) => postStockJournal(db, id),
  );
}
@Controller('inventory')
export class InventoryController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get(':outlet')
  list(@Req() req: FastifyRequest, @Param('outlet') outlet: string) {
    return this.sessions.authenticated(req, (actor) =>
      inventory(actor.db, operator(actor, parse(z.uuid(), outlet))),
    );
  }
  @Get(':outlet/:variant')
  card(
    @Req() req: FastifyRequest,
    @Param('outlet') outlet: string,
    @Param('variant') variant: string,
  ) {
    return this.sessions.authenticated(req, (actor) =>
      stockCard(actor.db, operator(actor, parse(z.uuid(), outlet)), parse(z.uuid(), variant)),
    );
  }
  @Post()
  write(@Req() req: FastifyRequest, @Body() body: unknown) {
    const input = parse(stockCommand, body);
    return this.sessions.authenticated(req, (actor) =>
      submitStock(actor.db, operator(actor, input.outlet), input.actions),
    );
  }
}
