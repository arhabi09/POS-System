import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ensureConnected } from '@pos/backend-shared-kernel/database';
import { directory, selectTenant } from '@pos/backend-core';
import { membershipAccess, effectivePermissions } from '@pos/backend-authorization';
import { subscription } from '@pos/backend-subscription';
import type { AccountContext, Session } from '@pos/contracts';
import type { FastifyRequest, FastifyReply } from 'fastify';
import type { DataSource, EntityManager } from 'typeorm';
import { hash, type Security } from './security.js';

type Row = {
  id: string;
  workspace_id: string | null;
  generation: number;
  refresh_hash: string;
  issued_at: Date;
};
export type Actor = {
  db: EntityManager;
  uid: string;
  sid: string;
  context: AccountContext;
  security: Security;
};
export async function audit(
  db: EntityManager,
  event: string,
  uid: string | null,
  tid: string | null = null,
  subject: string | null = null,
) {
  await db.query(
    'INSERT INTO identity.security_logs(event,user_id,workspace_id,subject_id) VALUES($1,$2,$3,$4)',
    [event, uid, tid, subject],
  );
}
export async function selectUser(db: EntityManager, uid: string) {
  await db.query("SELECT set_config('app.user_id',$1,true)", [uid]);
}
async function state(db: EntityManager, uid: string, tid: string | null): Promise<AccountContext> {
  const [profile] = await db.query<AccountContext['profile'][]>(
    'SELECT * FROM identity.profile($1)',
    [uid],
  );
  if (!profile) throw new UnauthorizedException();
  const workspaces = await directory(db);
  const current = workspaces.find((w) => w.id === tid);
  if (!current) return { profile, workspaces, active: null };
  await selectTenant(db, current.id);
  const grants = await membershipAccess(db, uid);
  const sub = await subscription(db);
  if (!grants || !sub) return { profile, workspaces, active: null };
  const days = Math.ceil((+sub.deadline - +sub.at) / 86400000);
  const billingNotice = !sub.enabled
    ? 'Langganan berakhir · Penjualan baru dinonaktifkan'
    : sub.state === 'past_due'
      ? 'Masa tenggang · Segera lunasi tagihan'
      : !sub.free && !sub.prepaid && [1, 3, 7].includes(days)
        ? 'Langganan berakhir dalam ' + String(days) + ' hari'
        : '';
  const { mid, is_owner, is_primary_owner, roles, outlets, outletNames } = grants;
  return {
    profile,
    workspaces,
    active: {
      ...current,
      mid,
      is_owner,
      is_primary_owner,
      roles,
      outlets,
      outletNames,
      plan: sub.free ? 'Free' : sub.plan,
      ...(is_owner && billingNotice ? { billingNotice } : {}),
      outletCapacity: sub.limits.outlets,
      business_type:
        (await db.query<{ business_type: string }[]>('SELECT business_type FROM core.tenants'))[0]
          ?.business_type ?? '',
      permissions: sub.enabled
        ? effectivePermissions(grants)
        : is_owner
          ? effectivePermissions(grants).filter(
              (p) =>
                p.endsWith('.read') ||
                ['products.view_cost', 'reports.profit', 'reports.export'].includes(p),
            )
          : [],
    },
  };
}

export class Sessions {
  constructor(
    readonly source: DataSource,
    readonly security: Security,
  ) {}
  async transaction<T>(work: (db: EntityManager) => Promise<T>) {
    await ensureConnected(this.source);
    return this.source.transaction(work);
  }
  async issue(
    db: EntityManager,
    uid: string,
    sid: string,
    tid: string | null,
    iat = Math.floor(Date.now() / 1000),
  ): Promise<Session> {
    const context = await state(db, uid, tid);
    if (tid && !context.active) throw new ForbiddenException();
    await db.query('UPDATE identity.user_sessions SET workspace_id=$1 WHERE id=$2', [tid, sid]);
    const accessToken = await this.security.sign(uid, sid, tid, context.active?.mid ?? null, iat);
    return { ...context, accessToken };
  }
  async start(uid: string, reply?: FastifyReply) {
    const sid = randomUUID();
    const token = this.security.refresh(uid, sid, 0);
    const session = await this.transaction(async (db) => {
      await selectUser(db, uid);
      await db.query(
        'INSERT INTO identity.user_sessions(id,user_id,refresh_hash) VALUES($1,$2,$3)',
        [sid, uid, hash(token)],
      );
      if (!reply)
        await db.query(
          "UPDATE identity.user_sessions SET expires_at=now()+interval '15 minutes' WHERE id=$1",
          [sid],
        );
      await audit(db, 'login', uid);
      const first = (await directory(db))[0];
      return this.issue(db, uid, sid, first?.id ?? null);
    });
    if (reply) this.security.cookies(reply, sid, token);
    return session;
  }
  async locked(db: EntityManager, uid: string, sid: string) {
    await selectUser(db, uid);
    const [session] = await db.query<Row[]>(
      `SELECT id,workspace_id,generation,refresh_hash,issued_at FROM identity.user_sessions
 WHERE id=$1 AND revoked_at IS NULL AND expires_at>now() FOR UPDATE`,
      [sid],
    );
    if (!session) throw new UnauthorizedException();
    return session;
  }
  async authenticated<T>(req: FastifyRequest, work: (actor: Actor) => Promise<T>) {
    const { sub: uid, sid, tid, mid } = await this.security.verify(req);
    return this.transaction(async (db) => {
      const row = await this.locked(db, uid, sid);
      if (row.workspace_id !== tid) throw new UnauthorizedException();
      const context = await state(db, uid, tid);
      if ((context.active?.mid ?? null) !== mid) throw new UnauthorizedException();
      return work({ db, uid, sid, context, security: this.security });
    });
  }
  async refresh(req: FastifyRequest, reply: FastifyReply) {
    const { uid, sid, generation, token } = this.security.readCookie(req);
    const result = await this.transaction(async (db) => {
      const row = await this.locked(db, uid, sid);
      const current = generation === row.generation && hash(token) === row.refresh_hash;
      const grace =
        generation + 1 === row.generation && Date.now() - row.issued_at.getTime() <= 10000;
      if (!current && !grace) {
        await db.query('UPDATE identity.user_sessions SET revoked_at=now() WHERE id=$1', [sid]);
        await audit(db, 'refresh.reused', uid);
        return null;
      }
      const next = this.security.refresh(uid, sid, current ? generation + 1 : row.generation);
      const issued = current ? new Date() : row.issued_at;
      if (current)
        await db.query(
          'UPDATE identity.user_sessions SET generation=generation+1,refresh_hash=$1,issued_at=$2 WHERE id=$3',
          [hash(next), issued, sid],
        );
      const active = (await directory(db)).find((w) => w.id === row.workspace_id);
      return {
        next,
        session: await this.issue(
          db,
          uid,
          sid,
          active?.id ?? null,
          Math.floor(issued.getTime() / 1000),
        ),
      };
    });
    if (!result) throw new UnauthorizedException();
    this.security.cookies(reply, sid, result.next);
    return result.session;
  }
  async logout(req: FastifyRequest, reply: FastifyReply, all: boolean) {
    const { uid, sid } = this.security.readCookie(req);
    await this.transaction(async (db) => {
      await selectUser(db, uid);
      if (all) await this.locked(db, uid, sid);
      await db.query(
        'UPDATE identity.user_sessions SET revoked_at=now() WHERE (id=$1 OR $2) AND revoked_at IS NULL',
        [sid, all],
      );
      if (all) await db.query('DELETE FROM identity.trusted_devices');
      await audit(db, all ? 'logout.all' : 'logout', uid);
    });
    this.security.cookies(reply, sid, '');
    return { ok: true };
  }
}
