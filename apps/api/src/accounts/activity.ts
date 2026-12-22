import {
  Get,
  Param,
  StreamableFile,
  Body,
  Controller,
  ForbiddenException,
  Inject,
  Post,
  Req,
  ConflictException,
} from '@nestjs/common';
import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import { auditCommand, type AuditResult } from '@pos/contracts';
import { parse } from './security.js';
import { Sessions } from './sessions.js';
@Controller('audit')
export class ActivityController {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get('profile/:id')
  profile(@Req() req: FastifyRequest, @Param('id') id: string) {
    return this.sessions.authenticated(req, async ({ db, context }) => {
      const a = context.active;
      if (!a?.is_owner) throw new ForbiddenException();
      const [profile] = await db.query<unknown[]>(
        'SELECT id,name,phone,credit_limit,created_at FROM customer.customers WHERE id=$1 AND deleted_at IS NULL FOR SHARE',
        [parse(z.uuid(), id)],
      );
      if (!profile) throw new ForbiddenException();
      await db.query(
        "INSERT INTO audit.activity(tenant_id,actor,device,action,source,detail,reason) VALUES($1,$2,'Web','Ekspor',uuidv7(),$3,'Profil pelanggan')",
        [a.id, a.mid, id],
      );
      return new StreamableFile(Buffer.from(JSON.stringify(profile)), {
        type: 'application/json',
        disposition: 'attachment; filename="pelanggan.json"',
      });
    });
  }
  @Post()
  list(@Req() req: FastifyRequest, @Body() body: unknown) {
    const c = parse(auditCommand, body);
    return this.sessions.authenticated(req, async ({ db, context }) => {
      const a = context.active;
      if (!a?.is_owner) throw new ForbiddenException();
      if (c.type === 'rule') {
        await db.query(
          'INSERT INTO audit.rules(tenant_id,actor,threshold,enabled) VALUES($1,$2,$3,$4)',
          [a.id, a.mid, c.threshold, c.enabled],
        );
        return { ok: true };
      }
      if (c.type === 'review') {
        const [done] = await db.query<unknown[]>(
          `INSERT INTO audit.reviews(tenant_id,id,actor,decision,note) SELECT tenant_id,id,$1,$2,$3 FROM audit.alerts WHERE id=$4 ON CONFLICT DO NOTHING RETURNING id`,
          [a.mid, c.decision, c.note, c.id],
        );
        if (!done) throw new ConflictException('Peringatan tidak ditemukan atau sudah ditinjau.');
        return { ok: true };
      }
      if (c.outlet && !a.outlets.includes(c.outlet)) throw new ForbiddenException();
      const entries = await db.query<AuditResult['entries']>(
        `SELECT l.id,l.at,m.display_name actor,l.device,l.action,l.detail,l.reason,l.amount,l.source,l.prior,l.current_value,p.display_name approver
 FROM audit.activity l JOIN core.tenant_memberships m ON m.id=l.actor
 LEFT JOIN core.tenant_memberships p ON p.id=l.approver
 WHERE ($1::uuid IS NULL OR l.outlet=$1) AND ($2::text IS NULL OR l.action=$2)
 AND ($3::date IS NULL OR (l.at AT TIME ZONE 'Asia/Jakarta')::date=$3)
 AND ($4::numeric IS NULL OR l.amount>=$4)
 AND strpos(lower(concat_ws(' ',m.display_name,l.device,l.detail,l.source,l.reason,p.display_name)),lower($5))>0
 AND ($6::uuid IS NULL OR EXISTS(SELECT 1 FROM audit.alerts x WHERE x.id=$6 AND x.shift=l.shift AND x.actor=l.actor AND l.action='Refund'))
 ORDER BY l.at DESC,l.id DESC LIMIT 100 OFFSET $7`,
        [
          c.outlet ?? null,
          c.action ?? null,
          c.day ?? null,
          c.minimum ?? null,
          c.q ?? '',
          c.alert ?? null,
          c.offset ?? 0,
        ],
      );
      const alerts = await db.query<AuditResult['alerts']>(
        `SELECT x.id,x.threshold,x.shift,l.at,m.display_name actor,r.decision,r.note FROM audit.alerts x JOIN audit.activity l ON l.id=x.id JOIN core.tenant_memberships m ON m.id=x.actor LEFT JOIN audit.reviews r ON r.id=x.id WHERE ($1::uuid IS NULL OR l.outlet=$1) ORDER BY l.at DESC`,
        [c.outlet ?? null],
      );
      const [rule] = await db.query<AuditResult['rule'][]>(
        'SELECT threshold,enabled FROM audit.rules ORDER BY at DESC,id DESC LIMIT 1',
      );
      return { entries, alerts, rule: rule ?? { threshold: 5, enabled: true } };
    });
  }
}
