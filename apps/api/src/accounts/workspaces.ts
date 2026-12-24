import { ForbiddenException, ConflictException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { createWorkspace, addOutlet, addMember, selectTenant } from '@pos/backend-core';
import { hashPassword } from '@pos/backend-identity';
import { grantRoles, assignableCodes, staffRoles } from '@pos/backend-authorization';
import { initializeLocations } from '@pos/backend-inventory';
import { initializeAccounts } from '@pos/backend-accounting';
import { startTrial, subscription, quota } from '@pos/backend-subscription';
import {
  businessProfileSchema,
  emailSchema,
  sellsFood,
  teamSchema,
  workspaceSchema,
} from '@pos/contracts';
import { z } from 'zod';
import { hash, parse, strongPin } from './security.js';
import { audit, type Actor } from './sessions.js';

export async function onboard({ db, uid, context }: Actor, input: unknown) {
  const fields = parse(workspaceSchema, input);
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [uid]);
  const [existing] = await db.query<{ workspace_id: string }[]>(
    'SELECT workspace_id FROM core.directory WHERE request_id=$1',
    [fields.requestId],
  );
  if (existing) return existing.workspace_id;
  const [row] = await db.query<{ id: string }[]>('SELECT uuidv7() id');
  if (!row) throw new ConflictException();
  const tid = row.id;
  const { outlet, warehouse } = await createWorkspace(db, tid, fields);
  const mid = await addMember(
    db,
    uid,
    tid,
    context.profile.full_name,
    outlet,
    true,
    fields.requestId,
  );
  await grantRoles(db, tid, mid, []);
  await initializeLocations(db, tid, warehouse);
  await initializeAccounts(db, tid);
  await startTrial(db, tid, fields.plan);
  await db.query("UPDATE core.tenants SET status='active' WHERE id=$1", [tid]);
  await audit(db, 'workspace.created', uid, tid, mid);
  return tid;
}
function staff(actor: Actor) {
  const current = actor.context.active;
  if (!current?.is_owner || !current.permissions.includes('staff.manage'))
    throw new ForbiddenException('Akses staf ditolak.');
  return current;
}
export async function expand(actor: Actor, input: unknown) {
  const { db, uid } = actor;
  const current = staff(actor);
  const { name } = parse(z.strictObject({ name: z.string().trim().min(1).max(120) }), input);
  await db.query('SELECT id FROM core.tenants FOR UPDATE');
  const outlets = await db.query<{ name: string }[]>('SELECT name FROM core.outlets');
  if (outlets.length >= (await quota(db, 'outlets')))
    throw new ForbiddenException('Batas outlet paket tercapai.');
  if (outlets.some((item) => item.name.toLowerCase() === name.toLowerCase()))
    throw new ConflictException('Nama outlet sudah digunakan.');
  const { outlet, warehouse } = await addOutlet(db, current.id, name);
  await initializeLocations(db, current.id, warehouse);
  await db.query(
    "INSERT INTO core.member_outlet_access SELECT tenant_id,id,$1 FROM core.tenant_memberships WHERE is_owner AND status='active'",
    [outlet],
  );
  await audit(db, 'outlet.created', uid, current.id, outlet);
  return current.id;
}
function owner(actor: Actor) {
  const current = actor.context.active;
  if (!current?.is_owner) throw new ForbiddenException('Hanya pemilik yang dapat mengubah profil.');
  return current;
}
const nameSchema = z.strictObject({ name: z.string().trim().min(1).max(120) });
/** Tagihan meja yang belum lunas di satu outlet, atau di seluruh usaha. */
export async function openBills(db: EntityManager, outlet?: string) {
  const [row] = await db.query<{ open: boolean }[]>(
    "SELECT EXISTS(SELECT 1 FROM fnb.bills WHERE body->>'status'='open' AND ($1::uuid IS NULL OR outlet_id=$1)) open",
    [outlet ?? null],
  );
  return row?.open ?? false;
}
/**
 * Ubah nama dan jenis usaha aktif. Jenis usaha hanya mengatur tampilan F&B; resep, meja dan
 * riwayat tetap tersimpan sehingga muncul lagi saat F&B diaktifkan kembali (SaaS-01).
 */
export async function updateWorkspace(actor: Actor, input: unknown) {
  const { db, uid } = actor;
  const current = owner(actor);
  const { name, businessType = current.business_type } = parse(businessProfileSchema, input);
  if (sellsFood(current.business_type) && !sellsFood(businessType) && (await openBills(db)))
    throw new ConflictException('Selesaikan tagihan meja yang masih terbuka terlebih dahulu.');
  await db.query('UPDATE core.tenants SET name=$1,business_type=$2 WHERE id=$3', [
    name,
    businessType,
    current.id,
  ]);
  if (name !== current.name) await audit(db, 'workspace.renamed', uid, current.id, current.id);
  if (businessType !== current.business_type)
    await audit(db, 'workspace.type_changed', uid, current.id, current.id);
  return current.id;
}
/** Ubah nama outlet; nama unik per usaha tanpa membedakan huruf besar-kecil. */
export async function renameOutlet(actor: Actor, id: string, input: unknown) {
  const current = owner(actor);
  const { name } = parse(nameSchema, input);
  if (!current.outlets.includes(id)) throw new ForbiddenException();
  await actor.db.query('SELECT id FROM core.tenants FOR UPDATE');
  const [taken] = await actor.db.query<{ id: string }[]>(
    'SELECT id FROM core.outlets WHERE lower(name)=lower($1) AND id<>$2',
    [name, id],
  );
  if (taken) throw new ConflictException('Nama outlet sudah digunakan.');
  await actor.db.query('UPDATE core.outlets SET name=$1 WHERE id=$2', [name, id]);
  await audit(actor.db, 'outlet.renamed', actor.uid, current.id, id);
  return current.id;
}
export async function team(actor: Actor) {
  staff(actor);
  const members = await actor.db.query<
    unknown[]
  >(`SELECT m.id,m.display_name,(SELECT email FROM identity.profile(m.user_id)) email,m.user_id IS NULL local,m.status,m.is_owner,g.roles,g.allowed,g.denied,
 (SELECT json_build_object('code',p.code,'changed',p.changed_at,'failures',p.attempts,'locked',coalesce(p.locked_until>now(),false)) FROM identity.employee_pins p WHERE p.membership_id=m.id) pin,
 ARRAY(SELECT outlet_id FROM core.member_outlet_access a WHERE a.membership_id=m.id) outlets
 FROM core.tenant_memberships m JOIN "authorization".grants g ON m.id=g.membership_id ORDER BY m.joined_at`);
  return { members: teamSchema.parse(members), permissionCodes: assignableCodes };
}
export async function invite(actor: Actor, input: unknown) {
  const active = staff(actor);
  const { email, role, outlet } = parse(
    z.strictObject({ email: emailSchema, role: z.enum(staffRoles), outlet: z.uuid() }),
    input,
  );
  if (!active.outlets.includes(outlet) || email === actor.context.profile.email)
    throw new ForbiddenException();
  const { security } = actor;
  await security.limit('invite', actor.uid, 10, 600);
  await security.limit('invite-day', actor.uid, 50, 86400);
  await security.limit('invite-to', email, 5, 86400);
  const code = active.id + '.' + randomBytes(24).toString('hex');
  await actor.db.query(
    'UPDATE core.tenant_invitations SET expires_at=now() WHERE email=$1 AND accepted_at IS NULL',
    [email],
  );
  await actor.db.query(
    'INSERT INTO core.tenant_invitations(tenant_id,token_hash,email,role,outlet_id) VALUES($1,$2,$3,$4,$5)',
    [active.id, hash(code), email, role, outlet],
  );
  await audit(actor.db, 'staff.invited', actor.uid, active.id);
  return { email, code };
}
export async function accept({ db, uid, context }: Actor, input: unknown) {
  const { code } = parse(z.strictObject({ code: z.string().trim().max(90) }), input);
  const tid = parse(z.uuid(), code.split('.')[0]);
  await selectTenant(db, tid);
  await db.query('SELECT id FROM core.tenants FOR UPDATE');
  const [invitation] = await db.query<{ role: string; outlet_id: string }[]>(
    `SELECT role,outlet_id FROM core.tenant_invitations WHERE token_hash=$1 AND email=$2 AND accepted_at IS NULL AND expires_at>now() FOR UPDATE`,
    [hash(code), context.profile.email],
  );
  const sub = await subscription(db);
  if (!invitation || !sub?.enabled) throw new ForbiddenException('Undangan tidak berlaku.');
  const [count] = await db.query<{ used: number; joined: boolean }[]>(
    "SELECT count(*) FILTER (WHERE NOT is_owner AND status='active')::int used,bool_or(user_id=$1) joined FROM core.tenant_memberships",
    [uid],
  );
  if (!count || count.joined || count.used >= (sub.limits.staff ?? Infinity))
    throw new ConflictException('Sudah bergabung atau kuota staf penuh.');
  const mid = await addMember(
    db,
    uid,
    tid,
    context.profile.full_name,
    invitation.outlet_id,
    false,
    randomUUID(),
  );
  await grantRoles(db, tid, mid, [invitation.role]);
  await db.query('UPDATE core.tenant_invitations SET accepted_at=now() WHERE token_hash=$1', [
    hash(code),
  ]);
  await audit(db, 'staff.joined', uid, tid, mid);
  return tid;
}
/** Ganti PIN kasir (SaaS-03). Sesi kasir berakhir agar PIN lama tidak dipakai di sesi yang terbuka. */
export async function resetPin(actor: Actor, input: unknown) {
  const active = staff(actor);
  const { db, uid } = actor;
  const { id, pin } = parse(
    z.strictObject({ id: z.uuid(), pin: z.string().regex(/^\d{6}$/) }),
    input,
  );
  strongPin(pin);
  const [changed] = await db.query<{ id: string }[]>(
    `WITH changed AS (UPDATE identity.employee_pins SET pin_hash=$1,attempts=0,locked_until=NULL,changed_at=now()
 WHERE membership_id=$2 RETURNING membership_id) SELECT membership_id id FROM changed`,
    [await hashPassword(pin), id],
  );
  if (!changed) throw new ConflictException('Anggota ini belum memiliki PIN kasir.');
  await db.query(
    'UPDATE identity.device_sessions SET ended_at=now() WHERE membership_id=$1 AND ended_at IS NULL',
    [id],
  );
  await audit(db, 'cashier.pin_reset', uid, active.id, id);
  return team(actor);
}
export async function changeAccess(actor: Actor, input: unknown) {
  const active = staff(actor);
  const { db, uid } = actor;
  const codes = z.array(z.enum(assignableCodes)).max(assignableCodes.length);
  const fields = parse(
    z.strictObject({
      id: z.uuid(),
      roles: z.array(z.enum(staffRoles)).max(4),
      allowed: codes,
      denied: codes,
      outlets: z.array(z.uuid()).max(100),
      status: z.enum(['active', 'suspended']),
    }),
    input,
  );
  if (fields.outlets.some((id) => !active.outlets.includes(id))) throw new ForbiddenException();
  const [member] = await db.query<{ status: string }[]>(
    'SELECT status FROM core.tenant_memberships WHERE id=$1 AND NOT is_owner FOR UPDATE',
    [fields.id],
  );
  if (!member) throw new ForbiddenException();
  if (member.status !== 'active' && fields.status === 'active') {
    await db.query('SELECT id FROM core.tenants FOR UPDATE');
    const [count] = await db.query<{ used: number }[]>(
      "SELECT count(*)::int used FROM core.tenant_memberships WHERE NOT is_owner AND status='active'",
    );
    if (!count || count.used >= (await quota(db, 'staff')))
      throw new ConflictException('Kuota staf penuh.');
  }
  await db.query(
    'UPDATE core.tenant_memberships SET status=$1,permissions_version=permissions_version+1 WHERE id=$2',
    [fields.status, fields.id],
  );
  await grantRoles(db, active.id, fields.id, fields.roles, fields.allowed, fields.denied);
  await db.query('DELETE FROM core.member_outlet_access WHERE membership_id=$1', [fields.id]);
  for (const outlet of new Set(fields.outlets))
    await db.query('INSERT INTO core.member_outlet_access VALUES($1,$2,$3)', [
      active.id,
      fields.id,
      outlet,
    ]);
  await audit(db, 'staff.access.changed', uid, active.id, fields.id);
  return team(actor);
}
