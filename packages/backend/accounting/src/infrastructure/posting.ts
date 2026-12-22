import type { EntityManager } from 'typeorm';
import { valid } from '../domain/books.js';
export { valid } from '../domain/books.js';
export async function periodOpen(db: EntityManager, tid: string, date: string, adjust = false) {
  await db.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1,57))', [tid]);
  const [closed] = await db.query<unknown[]>(
    `SELECT 1 FROM accounting.closed_periods WHERE $1::date BETWEEN starts AND ends
 UNION ALL SELECT 1 FROM accounting.periods WHERE starts=date_trunc('month',$1::date)::date AND (status='locked' OR (status='soft' AND NOT $2))`,
    [date, adjust],
  );
  return !closed;
}
export async function mapping(db: EntityManager, outlet: string, kind: string) {
  const rows = await db.query<{ code: string; target: string; version: number; active: boolean }[]>(
    `SELECT a.code,coalesce(r.target,a.code) target,coalesce(r.version,0) version,
 a.active AND NOT a.heading AND coalesce(b.active AND NOT b.heading,true) active
 FROM accounting.accounts a LEFT JOIN LATERAL (SELECT target,version FROM accounting.rules WHERE outlet_id=$1 AND kind=$2 AND original=a.code ORDER BY version DESC LIMIT 1) r ON true
 LEFT JOIN accounting.accounts b ON b.code=r.target`,
    [outlet, kind],
  );
  const byCode = new Map(rows.map((x) => [x.code, x]));
  return {
    version: Math.max(0, ...rows.map((x) => x.version)),
    code: (key: string) => {
      const row = byCode.get(key);
      valid(row?.active, 'Akun ' + key + ' tidak aktif atau bukan akun detail.');
      return row.target;
    },
  };
}
