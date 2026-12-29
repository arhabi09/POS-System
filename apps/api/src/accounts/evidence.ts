import { Body, Controller, ForbiddenException, Inject, Param, Post, Req } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { uploadEvidence, completeEvidence, evidenceInput } from '@pos/backend-file-storage';
import { reserveUpload } from '@pos/backend-subscription';
import { scope } from './sales.js';
import { parse } from './security.js';
import { Sessions } from './sessions.js';

async function upload(db: EntityManager, tid: string, mid: string, body: unknown) {
  const data = parse(evidenceInput, body);
  await reserveUpload(db, data.size);
  return uploadEvidence(db, tid, mid, data);
}

function check(grants: readonly string[]) {
  if (
    !grants.some((p) =>
      [
        'purchasing.create',
        'purchasing.receive',
        'purchasing.terminal',
        'suppliers.pay',
        'payments.receive',
        'payments.verify',
        'cash.record',
        'cash.deposit',
      ].includes(p),
    )
  )
    throw new ForbiddenException();
}

@Controller()
export class EvidenceController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}

  private async run<T>(
    req: FastifyRequest,
    cashier: boolean,
    action: (db: EntityManager, tid: string, mid: string) => Promise<T>,
  ) {
    if (cashier) {
      const v = await this.sessions.security.verifyCashier(req);
      return this.sessions.transaction(async (db) => {
        const actor = await scope(db, v);
        check(actor.permissions);
        return action(db, actor.tid, actor.mid);
      });
    }
    return this.sessions.authenticated(req, (actor) => {
      const a = actor.context.active;
      if (!a) throw new ForbiddenException();
      if (!a.is_owner) check(a.permissions);
      return action(actor.db, a.id, a.mid);
    });
  }

  @Post('files/uploads')
  upload(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.run(req, false, (db, tid, mid) => upload(db, tid, mid, body));
  }
  @Post('identity/cashier/files/uploads')
  cashierUpload(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.run(req, true, (db, tid, mid) => upload(db, tid, mid, body));
  }
  @Post('files/:id/complete')
  complete(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.run(req, false, (db, tid, mid) =>
      completeEvidence(db, tid, mid, parse(z.uuid(), id)),
    );
  }
  @Post('identity/cashier/files/:id/complete')
  cashierComplete(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.run(req, true, (db, tid, mid) =>
      completeEvidence(db, tid, mid, parse(z.uuid(), id)),
    );
  }
}
