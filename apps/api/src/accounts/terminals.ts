import { needsNetwork, sectionsFor } from './mobile-policy.js';
import { submitStock } from './inventory.js';
import { inventory, type Operator } from '@pos/backend-inventory';
import { stockAction } from '@pos/contracts';
import { offers, createRetailItem } from './catalog.js';
import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Req,
  Inject,
  ForbiddenException,
  UnauthorizedException,
  ConflictException,
  HttpException,
} from '@nestjs/common';
import { verify, createPublicKey } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import type { EntityManager } from 'typeorm';
import { z } from 'zod';
import { selectTenant } from '@pos/backend-core';
import { grantRoles, effectivePermissions, type Grants } from '@pos/backend-authorization';
import { hashPassword, checkPassword } from '@pos/backend-identity';
import { subscription, quota, restrictedSince } from '@pos/backend-subscription';
import { Sessions, audit, type Actor } from './sessions.js';
import { parse, strongPin } from './security.js';

const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{2,20}$/);
const pin = z.string().regex(/^\d{6}$/);
const name = z.string().trim().min(1).max(60);
const target = z.strictObject({ tid: z.uuid() });
function manager(actor: Actor, oid?: string) {
  const a = actor.context.active;
  if (!a?.permissions.includes('devices.manage') || (oid && !a.outlets.includes(oid)))
    throw new ForbiddenException();
  return a;
}
/** Periksa kode dan PIN karyawan di outlet. Lima kegagalan mengunci PIN selama 15 menit. */
export async function checkPin(
  db: EntityManager,
  code: string,
  pin: string,
  oid: string,
): Promise<{ mid: string } | { error: 401 | 423 }> {
  const [record] = await db.query<{ mid: string; pin_hash: string; blocked: boolean }[]>(
    `SELECT p.membership_id mid,p.pin_hash,p.locked_until>now() blocked
     FROM identity.employee_pins p JOIN core.member_outlet_access a ON a.membership_id=p.membership_id
     WHERE p.code=$1 AND a.outlet_id=$2 FOR UPDATE OF p`,
    [code, oid],
  );
  if (record?.blocked) return { error: 423 };
  if (!record || !(await checkPassword(pin, record.pin_hash))) {
    if (record)
      await db.query(
        `UPDATE identity.employee_pins SET attempts=(attempts+1)%5,locked_until=CASE WHEN attempts>=4 THEN now()+interval '15 minutes' END WHERE membership_id=$1`,
        [record.mid],
      );
    return { error: 401 };
  }
  await db.query(
    'UPDATE identity.employee_pins SET attempts=0,locked_until=NULL WHERE membership_id=$1',
    [record.mid],
  );
  return { mid: record.mid };
}
export async function cashier(db: EntityManager, mid: string, oid: string, sync = false) {
  const [row] = await db.query<(Grants & { name: string })[]>(
    `SELECT m.display_name AS name,m.is_owner,g.roles,g.allowed,g.denied,ARRAY[a.outlet_id] outlets
 FROM core.tenant_memberships m JOIN "authorization".grants g ON m.id=g.membership_id
 JOIN core.member_outlet_access a ON m.id=a.membership_id JOIN core.tenants t ON t.id=m.tenant_id
 WHERE m.id=$1 AND a.outlet_id=$2 AND m.status='active' AND t.status='active' FOR SHARE`,
    [mid, oid],
  );
  if (!row) throw new ForbiddenException();
  const permissions = effectivePermissions(row, sync || !!(await subscription(db))?.enabled, oid);
  if (!permissions.includes('sales.create')) throw new ForbiddenException();
  return { name: row.name, permissions };
}
@Controller('identity')
export class Terminals {
  constructor(@Inject(Sessions) private readonly sessions: Sessions) {}
  @Get('devices')
  list(@Req() req: FastifyRequest) {
    return this.sessions.authenticated(req, async (actor) => {
      const a = manager(actor);
      return actor.db.query<{ did: string; oid: string; name: string }[]>(
        `SELECT d.id did,d.outlet_id oid,r.name FROM identity.devices d JOIN core.registers r ON r.id=d.register_id WHERE d.revoked_at IS NULL AND NOT d.provisional AND d.outlet_id=ANY($1::uuid[]) ORDER BY r.name`,
        [a.outlets],
      );
    });
  }
  @Post('devices')
  bind(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { oid, terminal, publicKey } = parse(
      z.strictObject({
        oid: z.uuid(),
        terminal: name,
        publicKey: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
      }),
      body,
    );
    return this.sessions.authenticated(req, async (actor) => {
      const a = manager(actor, oid);
      const { db, uid } = actor;
      await db.query('SELECT id FROM core.tenants FOR UPDATE');
      const devices = await db.query<{ public_key: string }[]>(
        'SELECT public_key FROM identity.devices WHERE revoked_at IS NULL AND (NOT provisional OR reserved_until>now())',
      );
      if (
        devices.length >= (await quota(db, 'devices')) ||
        devices.some((d) => d.public_key === publicKey)
      )
        throw new ConflictException('Batas perangkat tercapai atau perangkat sudah terdaftar.');
      // Membuka katalog saja tidak boleh menghalangi pendaftaran HP toko.
      await db.query(
        `UPDATE identity.devices d SET revoked_at=now()
        WHERE d.public_key=$1 AND d.registered_by=$2 AND d.personal AND d.provisional
        AND d.revoked_at IS NULL AND d.reserved_until IS NULL
        AND NOT EXISTS(SELECT FROM sales.shifts s WHERE s.device_id=d.id)`,
        [publicKey, uid],
      );
      const [device] = await db.query<{ did: string }[]>(
        `WITH terminal AS (INSERT INTO core.registers(tenant_id,outlet_id,name) VALUES($1,$2,$3)
 ON CONFLICT(tenant_id,outlet_id,name) DO UPDATE SET name=excluded.name RETURNING id)
 INSERT INTO identity.devices(tenant_id,outlet_id,register_id,registered_by,public_key)
 SELECT $1,$2,id,$4,$5 FROM terminal ON CONFLICT DO NOTHING RETURNING id did`,
        [a.id, oid, terminal, uid, publicKey],
      );
      if (!device) throw new ConflictException('Terminal masih terhubung.');
      await audit(db, 'device.registered', uid, a.id, device.did);
      return {
        did: device.did,
        tid: a.id,
        oid,
        terminal,
        business: a.name,
        outlet: a.outletNames[a.outlets.indexOf(oid)],
        serverKey: this.sessions.security.terminalKey(),
      };
    });
  }
  @Post('devices/revoke')
  revoke(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { did } = parse(z.strictObject({ did: z.uuid() }), body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = manager(actor);
      const [row] = await actor.db.query<{ id: string }[]>(
        'WITH d AS (UPDATE identity.devices SET revoked_at=now() WHERE id=$1 AND outlet_id=ANY($2::uuid[]) AND revoked_at IS NULL RETURNING id) SELECT * FROM d',
        [did, a.outlets],
      );
      if (!row) throw new ForbiddenException();
      await actor.db.query(
        'UPDATE identity.device_sessions SET ended_at=now() WHERE device_id=$1 AND ended_at IS NULL',
        [did],
      );
      await audit(actor.db, 'device.revoked', actor.uid, a.id, did);
      return { ok: true };
    });
  }
  @Post('cashiers')
  create(@Req() req: FastifyRequest, @Body() body: unknown) {
    const fields = parse(z.strictObject({ oid: z.uuid(), code, name, pin }), body);
    return this.sessions.authenticated(req, async (actor) => {
      const a = manager(actor, fields.oid);
      strongPin(fields.pin);
      if (!a.permissions.includes('staff.manage')) throw new ForbiddenException();
      const db = actor.db;
      await db.query('SELECT id FROM core.tenants FOR UPDATE');
      const [count] = await db.query<{ used: number }[]>(
        "SELECT count(*)::int used FROM core.tenant_memberships WHERE status='active' AND NOT is_owner",
      );
      if (!count || count.used >= (await quota(db, 'staff')))
        throw new ConflictException('Kuota staf penuh.');
      const [member] = await db.query<{ id: string }[]>(
        'INSERT INTO core.tenant_memberships(tenant_id,display_name) VALUES($1,$2) RETURNING id',
        [a.id, fields.name],
      );
      if (!member) throw new ConflictException();
      await grantRoles(db, a.id, member.id, ['Kasir']);
      await db.query('INSERT INTO core.member_outlet_access VALUES($1,$2,$3)', [
        a.id,
        member.id,
        fields.oid,
      ]);
      const [saved] = await db.query<{ code: string }[]>(
        'INSERT INTO identity.employee_pins(tenant_id,membership_id,code,pin_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING code',
        [a.id, member.id, fields.code, await hashPassword(fields.pin)],
      );
      if (!saved) throw new ConflictException('Kode sudah digunakan.');
      await audit(db, 'cashier.created', actor.uid, a.id, member.id);
      return { mid: member.id };
    });
  }
  @Post('devices/:id/challenge')
  challenge(@Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    return this.sessions.security.challenge(parse(target, body).tid, parse(z.uuid(), id), req.ip);
  }
  @Post('devices/:id/token')
  async unlock(@Param('id') id: string, @Body() body: unknown, @Req() req: FastifyRequest) {
    const did = parse(z.uuid(), id);
    if (req.headers['x-device-id'] !== did) throw new UnauthorizedException();
    const input = parse(
      target.extend({
        challenge: z.string().length(43),
        signature: z.string().length(88),
        code,
        pin,
      }),
      body,
    );
    const { tid, challenge, signature } = input;
    const security = this.sessions.security;
    await security.takeChallenge(tid, did, challenge);
    const result = await this.sessions.transaction(async (db) => {
      await selectTenant(db, tid);
      const [device] = await db.query<{ public_key: string; oid: string }[]>(
        'SELECT public_key,outlet_id oid FROM identity.devices WHERE id=$1 AND revoked_at IS NULL AND NOT personal FOR UPDATE',
        [did],
      );
      if (!device) throw new ForbiddenException();
      const key = createPublicKey({
        key: {
          kty: 'OKP',
          crv: 'Ed25519',
          x: Buffer.from(device.public_key, 'base64').toString('base64url'),
        },
        format: 'jwk',
      });
      if (!verify(null, Buffer.from(challenge), key, Buffer.from(signature, 'base64')))
        throw new UnauthorizedException();
      const checked = await checkPin(db, input.code, input.pin, device.oid);
      if ('error' in checked) {
        await audit(db, 'cashier.failed', null, tid, did);
        return checked;
      }
      const record = checked;
      const { mid } = record;
      const { oid } = device;
      const profile = await cashier(db, mid, oid, true);
      const syncOnly = (await restrictedSince(db, did)) !== null;
      await db.query(
        'UPDATE identity.device_sessions SET ended_at=now() WHERE device_id=$1 AND ended_at IS NULL',
        [did],
      );
      const [session] = await db.query<{ sid: string }[]>(
        'INSERT INTO identity.device_sessions(tenant_id,device_id,membership_id) VALUES($1,$2,$3) RETURNING id sid',
        [tid, did, mid],
      );
      if (!session) throw new ConflictException();
      const claims = { sid: session.sid, mid, tid, did, oid };
      if (syncOnly)
        return {
          name: profile.name,
          permissions: [],
          syncOnly: true,
          accessToken: await security.cashier(claims),
        };
      const issued = Date.now();
      const sub = await subscription(db);
      const onlineOnly = !sub || needsNetwork(sub.plan, sub.free);
      const packet = onlineOnly
        ? undefined
        : security.packet({
            ...claims,
            ...profile,
            issued,
            validUntil: issued + 86400000,
            code: input.code,
            digest: await hashPassword(input.pin),
          });
      await audit(db, 'cashier.login', null, tid, mid);
      const [access] = await db.query<{ sections: string[] }[]>(
        'SELECT sections FROM identity.mobile_access WHERE membership_id=$1',
        [mid],
      );
      return {
        ...profile,
        accessToken: await security.cashier(claims),
        onlineOnly,
        packet,
        mobileAccess: sectionsFor(false, access?.sections ?? [], profile.permissions).length > 0,
      };
    });
    if ('error' in result)
      throw new HttpException(
        result.error === 423 ? 'PIN terkunci selama 15 menit.' : 'Kode atau PIN salah.',
        result.error,
      );
    return result;
  }
  @Post('devices/finish')
  finish(@Req() req: FastifyRequest) {
    return this.sessions.authenticated(req, async ({ db, uid, sid }) => {
      await db.query('UPDATE identity.user_sessions SET revoked_at=now() WHERE id=$1', [sid]);
      await audit(db, 'device.setup.finished', uid);
      return { ok: true };
    });
  }
  @Post('cashier/lock')
  async lock(@Req() req: FastifyRequest) {
    const { tid, did, sid, mid } = await this.sessions.security.verifyCashier(req);
    return this.sessions.transaction(async (db) => {
      await selectTenant(db, tid);
      await db.query(
        'UPDATE identity.device_sessions SET ended_at=now() WHERE id=$1 AND device_id=$2 AND ended_at IS NULL',
        [sid, did],
      );
      await audit(db, 'cashier.locked', null, tid, mid);
      return { ok: true };
    });
  }
  @Post('cashier/catalog/retail')
  async retail(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.withCashier(req, async (db, profile, _oid, user) => {
      if (
        !profile.permissions.includes('products.read') ||
        !profile.permissions.includes('products.create') ||
        !(await subscription(db))?.enabled
      )
        throw new ForbiddenException();
      return createRetailItem(db, user.tid, user.mid, body);
    });
  }
  @Post('cashier/catalog')
  async catalog(@Req() req: FastifyRequest, @Body() body: unknown) {
    return this.withCashier(req, (db, profile, oid) => {
      if (!profile.permissions.includes('products.read')) throw new ForbiddenException();
      return offers(db, body, [oid], oid);
    });
  }
  @Post('cashier/inventory')
  async stock(@Req() req: FastifyRequest, @Body() body: unknown) {
    const { variant, action } = parse(
      z.strictObject({ variant: z.uuid(), action: stockAction.optional() }),
      body,
    );
    return this.withCashier(req, async (db, _, oid, user) => {
      if (action) {
        if (action.variant !== variant || !['request', 'receive', 'cancel'].includes(action.kind))
          throw new ForbiddenException();
        await submitStock(db, user, [action]);
      }
      return inventory(db, user, variant);
    });
  }
  @Get('cashier')
  async status(@Req() req: FastifyRequest) {
    return this.withCashier(req, (_, profile) => Promise.resolve(profile));
  }
  private async withCashier<T>(
    req: FastifyRequest,
    work: (
      db: EntityManager,
      p: Awaited<ReturnType<typeof cashier>>,
      oid: string,
      user: Operator,
    ) => Promise<T>,
  ) {
    const { tid, did, oid, sid, mid } = await this.sessions.security.verifyCashier(req);
    const result = await this.sessions.transaction(async (db) => {
      await selectTenant(db, tid);
      const [session] = await db.query<{ id: string }[]>(
        `SELECT s.id FROM identity.device_sessions s JOIN identity.devices d ON s.device_id=d.id WHERE s.id=$1 AND d.id=$2 AND d.outlet_id=$3 AND s.membership_id=$4 AND s.ended_at IS NULL AND d.revoked_at IS NULL`,
        [sid, did, oid, mid],
      );
      if (!session) throw new UnauthorizedException();
      if ((await restrictedSince(db, did)) !== null) return null;
      const profile = await cashier(db, mid, oid, true);
      return work(db, profile, oid, {
        mid,
        tid,
        oid,
        owner: false,
        permissions: profile.permissions.filter((p) => p !== 'products.view_cost'),
      });
    });
    if (result === null) throw new ForbiddenException('Langganan berakhir.');
    return result;
  }
}
