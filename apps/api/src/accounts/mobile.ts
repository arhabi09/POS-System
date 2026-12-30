import {
  Body,
  Controller,
  Post,
  Req,
  Inject,
  ForbiddenException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { createPublicKey, verify } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { reportFilter, type ReportResult } from '@pos/contracts';
import { action, original, render } from '@pos/backend-reporting';
import { report } from '@pos/backend-accounting';
import { quota, subscription } from '@pos/backend-subscription';
import { Sessions, audit, type Actor } from './sessions.js';
import { parse } from './security.js';
import { scope } from './scope.js';
import { cashier } from './terminals.js';
import { sections, sectionsFor, needsNetwork } from './mobile-policy.js';

function owner(actor: Actor) {
  const a = actor.context.active;
  if (!a?.is_owner) throw new ForbiddenException();
  return a;
}
async function mobileGrants(db: EntityManager, mid: string) {
  const [row] = await db.query<{ sections: string[] }[]>(
    'SELECT sections FROM identity.mobile_access WHERE membership_id=$1',
    [mid],
  );
  return row?.sections ?? [];
}
type Reader = {
  id: string;
  mid: string;
  is_owner: boolean;
  outlets: string[];
  permissions: string[];
};
async function read(db: EntityManager, a: Reader, body: unknown) {
  const f = parse(reportFilter, body);
  if (!a.outlets.includes(f.outlet)) throw new ForbiddenException();
  const access = sectionsFor(a.is_owner, await mobileGrants(db, a.mid), a.permissions);
  if (!access.length)
    throw new ForbiddenException('Akses usaha di HP belum diberikan atau telah dicabut.');
  const has = (s: (typeof sections)[number]) => access.includes(s);
  if (access.length === 1 && has('manage'))
    return { access, stats: [], tables: {}, warnings: [], at: new Date().toISOString() };
  let extra: ReportResult['stats'] = [];
  const result = await action(
    db,
    a,
    { type: 'run', filter: { ...f, page: 'summary' } },
    async () => {
      const books = await report(
        db,
        { tid: a.id, mid: a.mid, owner: a.is_owner, permissions: a.permissions, oid: f.outlet },
        f.from,
        f.to,
      );
      const v = books.current;
      if (has('profit'))
        extra = [
          ['Modal barang', v.cost],
          ['Biaya usaha', v.expenses],
          ['Operasional', v.operating],
          ['Investasi', v.investing],
          ['Pendanaan', v.financing],
        ].map(([label, value]) => [label ?? '', 'Rp' + Number(value).toLocaleString('id-ID'), '—']);
      return books;
    },
    false,
  );
  if (!('tables' in result)) throw new ForbiddenException();
  const data = result as ReportResult;
  const tables: typeof data.tables = {};
  for (const key of Object.keys(data.tables) as (keyof typeof data.tables)[]) {
    const t = data.tables[key];
    if (!t || key === 'alerts') continue;
    const allowed =
      key === 'finance'
        ? has('debt')
        : ['stock', 'low', 'dead'].includes(key)
          ? has('stock')
          : has('sales');
    if (!allowed) continue;
    const keep = t.headers.map(
      (h) =>
        has('profit') || !['HPP', 'Laba kotor', 'Margin', 'Mutasi', 'Nilai tersedia'].includes(h),
    );
    const trim = (r: string[]) => r.filter((_, i) => keep[i]);
    tables[key] = {
      title: key === 'product' ? 'Penjualan produk' : t.title,
      headers: trim(t.headers),
      rows: t.rows.map(trim),
    };
  }
  const stats = data.stats.filter(([k]) => {
    if (['Utang', 'Piutang'].includes(k)) return has('debt');
    if (['Penjualan bersih', 'Transaksi', 'Rata-rata pesanan', 'Diskon'].includes(k))
      return has('sales');
    return has('profit');
  });
  return {
    access,
    stats: [...stats, ...extra],
    tables,
    at: data.at,
    warnings: a.is_owner ? data.warnings : [],
    partial: data.partial,
    pending: data.pending,
  };
}
@Controller('mobile')
export class Mobile {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Post('export')
  exportFile(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { format, id } = parse(
      z.strictObject({ format: z.enum(['pdf', 'xlsx']), id: z.uuid() }),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const a = owner(actor);
      const data = await original(actor.db, a, id, format);
      return (await render(data, format)).toString('base64');
    });
  }
  @Post('overview')
  overview(@Req() req: FastifyRequest, @Body() body: unknown) {
    if (req.headers['x-device-id'])
      return this.sessions.security.verifyCashier(req).then((v) =>
        this.sessions.transaction(async (db) => {
          const ctx = await scope(db, v);
          return read(
            db,
            {
              id: v.tid,
              mid: v.mid,
              is_owner: false,
              outlets: [v.oid],
              permissions: ctx.permissions,
            },
            body,
          );
        }),
      );
    return this.sessions.authenticated(req, ({ db, context }) => {
      if (!context.active) throw new ForbiddenException();
      return read(db, context.active, body);
    });
  }
  @Post('access')
  access(@Req() req: FastifyRequest, @Body() body: unknown) {
    const input = parse(
      z.strictObject({ id: z.uuid(), sections: z.array(z.enum(sections)).max(5).optional() }),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const a = owner(actor);
      const { db } = actor;
      if (!a.permissions.includes('staff.manage')) throw new ForbiddenException();
      if (input.sections) {
        const rows = await db.query<unknown[]>(
          `INSERT INTO identity.mobile_access(tenant_id,membership_id,sections)
 SELECT tenant_id,id,$2 FROM core.tenant_memberships WHERE id=$1 AND NOT is_owner AND status='active'
 ON CONFLICT(tenant_id,membership_id) DO UPDATE SET sections=excluded.sections RETURNING membership_id`,
          [input.id, input.sections],
        );
        if (!rows.length) throw new ForbiddenException();
        await audit(db, 'mobile.access.changed', actor.uid, a.id, input.id);
      }
      return mobileGrants(db, input.id);
    });
  }
  @Post('renew')
  renew(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { did, sid, oid } = parse(
      z.strictObject({ did: z.uuid(), sid: z.uuid(), oid: z.uuid() }),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const a = owner(actor);
      const claims = { tid: a.id, mid: a.mid, did, sid, oid };
      await scope(actor.db, claims);
      const [device] = await actor.db.query<{ provisional: boolean }[]>(
        'SELECT provisional FROM identity.devices WHERE personal AND id=$1',
        [did],
      );
      if (!device) throw new ForbiddenException();
      return {
        accessToken: await actor.security.cashier(claims),
        onlineOnly: needsNetwork(a.plan, false),
        provisional: device.provisional,
      };
    });
  }
  @Post('sell')
  sell(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { oid, publicKey, challenge, signature } = parse(
      z.strictObject({
        oid: z.uuid(),
        publicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
        challenge: z.string().length(43),
        signature: z.string().length(88),
      }),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const a = owner(actor);
      if (!a.outlets.includes(oid) || !a.permissions.includes('sales.create'))
        throw new ForbiddenException();
      const { db, security, uid } = actor;
      await security.takeChallenge(a.id, oid, challenge);
      const key = createPublicKey({
        key: {
          kty: 'OKP',
          crv: 'Ed25519',
          x: Buffer.from(publicKey, 'base64').toString('base64url'),
        },
        format: 'jwk',
      });
      if (!verify(null, Buffer.from(challenge), key, Buffer.from(signature, 'base64')))
        throw new UnauthorizedException();
      await db.query('SELECT id FROM core.tenants FOR UPDATE');
      const profile = await cashier(db, a.mid, oid);
      await db.query(
        `UPDATE identity.devices d SET revoked_at=now()
        WHERE d.public_key=$1 AND d.registered_by=$2 AND d.personal AND d.provisional
        AND d.outlet_id<>$3 AND d.revoked_at IS NULL AND d.reserved_until IS NULL
        AND NOT EXISTS(SELECT FROM sales.shifts s WHERE s.device_id=d.id)`,
        [publicKey, uid, oid],
      );
      const [prior] = await db.query<
        { id: string; outlet_id: string; provisional: boolean; personal: boolean; name: string }[]
      >(
        `SELECT d.id,d.outlet_id,d.provisional,d.personal,r.name FROM identity.devices d JOIN core.registers r ON r.id=d.register_id WHERE d.public_key=$1 AND d.revoked_at IS NULL`,
        [publicKey],
      );
      if (prior && (!prior.personal || prior.outlet_id !== oid))
        throw new ConflictException('HP sudah terhubung ke terminal lain. Periksa perangkat.');
      let did = prior?.id;
      const terminal =
        prior?.name ?? 'HP ' + profile.name.slice(0, 30) + ' ' + publicKey.slice(0, 7);
      if (!did) {
        const [device] = await db.query<{ id: string }[]>(
          `WITH r AS (INSERT INTO core.registers(tenant_id,outlet_id,name) VALUES($1,$2,$3) ON CONFLICT(tenant_id,outlet_id,name) DO UPDATE SET name=excluded.name RETURNING id)
 INSERT INTO identity.devices(tenant_id,outlet_id,register_id,registered_by,public_key,personal,provisional)
 SELECT $1,$2,id,$4,$5,true,true FROM r RETURNING id`,
          [a.id, oid, terminal, uid, publicKey],
        );
        if (!device) throw new ConflictException();
        did = device.id;
      }
      await db.query(
        'UPDATE identity.device_sessions SET ended_at=now() WHERE device_id=$1 AND ended_at IS NULL',
        [did],
      );
      const [session] = await db.query<{ sid: string }[]>(
        'INSERT INTO identity.device_sessions(tenant_id,device_id,membership_id) VALUES($1,$2,$3) RETURNING id sid',
        [a.id, did, a.mid],
      );
      if (!session) throw new ConflictException();
      const [info] = await db.query<{ solo: boolean; opening: string }[]>(
        `SELECT NOT EXISTS(SELECT FROM core.tenant_memberships WHERE NOT is_owner AND status='active') solo,coalesce((SELECT trim_scale(counted_total)::text FROM sales.shifts WHERE device_id=$1 AND counted_total IS NOT NULL ORDER BY closed_at DESC LIMIT 1),'0') opening`,
        [did],
      );
      await audit(db, 'mobile.sell', uid, a.id, did);
      return {
        binding: {
          tid: a.id,
          did,
          oid,
          terminal,
          business: a.name,
          outlet: a.outletNames[a.outlets.indexOf(oid)],
          serverKey: security.terminalKey(),
          personal: true,
        },
        cashier: {
          ...profile,
          sid: session.sid,
          ...info,
          mid: a.mid,
          provisional: prior?.provisional ?? true,
          onlineOnly: needsNetwork(a.plan, false),
          accessToken: await security.cashier({
            tid: a.id,
            did,
            oid,
            mid: a.mid,
            sid: session.sid,
          }),
        },
      };
    });
  }
  @Post('checkout')
  async checkout(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { release } = parse(z.strictObject({ release: z.boolean().default(false) }), body);
    const v = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      await scope(db, v);
      await db.query('SELECT id FROM core.tenants FOR UPDATE');
      const [d] = await db.query<{ provisional: boolean }[]>(
        'SELECT provisional FROM identity.devices WHERE id=$1 AND revoked_at IS NULL FOR UPDATE',
        [v.did],
      );
      if (!d) throw new ForbiddenException();
      if (d.provisional) {
        const [used] = await db.query<{ n: number }[]>(
          'SELECT count(*)::int n FROM identity.devices WHERE id<>$1 AND revoked_at IS NULL AND (NOT provisional OR reserved_until>now())',
          [v.did],
        );
        if (!release && (used?.n ?? 0) >= (await quota(db, 'devices')))
          throw new ConflictException(
            'Kuota perangkat penuh. Kelola perangkat di Lainnya. Keranjang tetap tersimpan.',
          );
        await db.query(
          "UPDATE identity.devices SET reserved_until=CASE WHEN $2 THEN NULL ELSE now()+interval '15 minutes' END WHERE id=$1",
          [v.did, release],
        );
      }
      const sub = await subscription(db);
      return { provisional: d.provisional, onlineOnly: !sub || needsNetwork(sub.plan, sub.free) };
    });
  }
}
