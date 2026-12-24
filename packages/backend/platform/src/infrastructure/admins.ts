import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';

export type Admin = {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  password_issued_at: Date;
  mfa_secret: Buffer | null;
  mfa_confirmed_at: Date | null;
  last_step: string;
};
const digest = (token: string) => createHash('sha256').update(token).digest();

export async function findAdmin(db: EntityManager, by: { email: string } | { id: string }) {
  const [row] = await db.query<Admin[]>(
    `SELECT id,email,name,password_hash,password_issued_at,mfa_secret,mfa_confirmed_at,last_step
 FROM platform.admins WHERE active AND ${'email' in by ? 'email' : 'id'}=$1`,
    ['email' in by ? by.email : by.id],
  );
  return row;
}
/** Simpan rahasia autentikator baru selama belum ada yang dikonfirmasi. */
export async function saveSecret(db: EntityManager, id: string, sealed: Buffer) {
  await db.query(
    'UPDATE platform.admins SET mfa_secret=$2,last_step=0 WHERE id=$1 AND mfa_confirmed_at IS NULL',
    [id, sealed],
  );
}
/** Catat kode terpakai. False bila kode yang sama sudah dipakai permintaan lain. */
export async function markStep(db: EntityManager, id: string, step: number) {
  const rows = await db.query<unknown[]>(
    `WITH used AS (UPDATE platform.admins SET last_step=$2,mfa_confirmed_at=coalesce(mfa_confirmed_at,now())
 WHERE id=$1 AND last_step<$2 RETURNING id) SELECT id FROM used`,
    [id, step],
  );
  return rows.length > 0;
}
export async function openSession(db: EntityManager, id: string, token: string) {
  await db.query('INSERT INTO platform.sessions(admin_id,token_hash) VALUES($1,$2)', [
    id,
    digest(token),
  ]);
}
/** ID pengelola pemilik sesi, atau null. `touch` false untuk pembaruan otomatis layar. */
export async function sessionAdmin(db: EntityManager, token: string, touch: boolean) {
  try {
    const [row] = await db.query<{ id: string }[]>('SELECT platform.require($1,$2) id', [
      token,
      touch,
    ]);
    return row?.id ?? null;
  } catch (error) {
    if (expired(error)) return null;
    throw error;
  }
}
/** Fungsi platform menolak sesi yang berakhir dengan SQLSTATE 28000. */
export const expired = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '28000';
export async function signOut(db: EntityManager, token: string) {
  await db.query('SELECT platform.sign_out($1)', [token]);
}
