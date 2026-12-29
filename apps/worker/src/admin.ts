import { randomBytes } from 'node:crypto';
import { hashPassword } from '@pos/backend-identity';
import { Client } from 'pg';

/**
 * Buat pengelola platform atau terbitkan ulang aksesnya. Kata sandi acak hanya dikembalikan sekali,
 * autentikator lama dilepas dan semua sesinya berakhir. Aplikasi sendiri tidak punya hak ini.
 */
export async function issueAdmin(url: string, email: string, name: string): Promise<string> {
  const address = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || !name.trim())
    throw new Error('Gunakan pnpm admin:issue <email> "<nama>"');
  const password = randomBytes(18).toString('base64url');
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    await db.query('BEGIN');
    // Dua penerbitan pertama yang bersamaan tidak boleh membuat dua pemilik.
    await db.query('LOCK TABLE platform.admins IN SHARE ROW EXCLUSIVE MODE');
    const existing = await db.query('SELECT 1 FROM platform.admins WHERE email<>$1 LIMIT 1', [
      address,
    ]);
    if (existing.rowCount)
      throw new Error('Konsol sudah memiliki pemilik. Pembuatan akun kedua ditolak.');
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO platform.admins(email,name,password_hash) VALUES($1,$2,$3) ON CONFLICT(email) DO UPDATE SET
 name=excluded.name,password_hash=excluded.password_hash,password_issued_at=now(),mfa_secret=NULL,mfa_confirmed_at=NULL,
 last_step=0,active=true RETURNING id`,
      [address, name.trim(), await hashPassword(password)],
    );
    const id = rows[0]?.id;
    await db.query(
      'UPDATE platform.sessions SET revoked_at=now() WHERE admin_id=$1 AND revoked_at IS NULL',
      [id],
    );
    await db.query(
      "INSERT INTO identity.security_logs(event,user_id) VALUES('platform.admin_issued',$1)",
      [id],
    );
    await db.query('COMMIT');
    return password;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    await db.end();
  }
}
/** Matikan akses pengelola. Riwayatnya tetap tersimpan. */
export async function disableAdmin(url: string, email: string): Promise<boolean> {
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const { rowCount } = await db.query(
      `WITH off AS (UPDATE platform.admins SET active=false WHERE email=$1 RETURNING id),
 logged AS (INSERT INTO identity.security_logs(event,user_id) SELECT 'platform.admin_disabled',id FROM off)
 SELECT id FROM off`,
      [email.trim().toLowerCase()],
    );
    return !!rowCount;
  } finally {
    await db.end();
  }
}

/** Cari ID tanpa menerbitkan ulang akses atau mengubah autentikator. */
export async function adminId(url: string, email: string) {
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const { rows } = await db.query<{ id: string }>(
      'SELECT id FROM platform.admins WHERE email=$1 AND active',
      [email.trim().toLowerCase()],
    );
    return rows[0]?.id;
  } finally {
    await db.end();
  }
}
