import type { EntityManager } from 'typeorm';
import { mapping, periodOpen, valid } from './posting.js';

/** Hari pertama setelah periode tertutup terakhir. Koreksi HPP hanya boleh sejak tanggal ini. */
export async function openFrom(db: EntityManager, tid: string) {
  await db.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1,57))', [tid]);
  const [row] = await db.query<{ day: string | null }[]>(
    `SELECT max(ends)::text AS day FROM (SELECT ends+1 ends FROM accounting.closed_periods WHERE tenant_id=$1
 UNION ALL SELECT (starts+interval '1 month')::date FROM accounting.periods WHERE tenant_id=$1 AND status IN ('soft','locked')) x`,
    [tid],
  );
  return row?.day ?? null;
}

const counter = (kind: string) =>
  ['sale', 'return', 'purchase_cost'].includes(kind)
    ? '5101'
    : kind === 'purchase_return'
      ? '5102'
      : '6101';

/** Jurnal koreksi HPP pada tanggal mutasi asalnya, dengan pemetaan akun jenis mutasi itu. */
export async function postCostJournals(
  db: EntityManager,
  tid: string,
  outlet: string,
  changes: { id: string; kind: string; date: string; amount: string }[],
) {
  for (const month of new Set(changes.map((c) => c.date.slice(0, 7))))
    valid(await periodOpen(db, tid, month + '-01'), 'Periode akuntansi terkunci.');
  const lines = [];
  for (const kind of new Set(changes.map((c) => c.kind))) {
    const name =
      (kind === 'purchase_return' ? 'purchase.' : 'stock.') + kind.replace('purchase_', '');
    const map = await mapping(db, outlet, name);
    for (const c of changes.filter((x) => x.kind === kind)) {
      const up = !c.amount.startsWith('-');
      const [debit, credit] = up ? ['1104', counter(kind)] : [counter(kind), '1104'];
      lines.push({
        source: c.id,
        day: c.date,
        kind: name,
        debit: map.code(debit),
        credit: map.code(credit),
        original_debit: debit,
        original_credit: credit,
        amount: c.amount.replace('-', ''),
        version: map.version,
      });
    }
  }
  valid(
    lines.every((l) => l.debit !== l.credit),
    'Akun debit dan kredit harus berbeda.',
  );
  await db.query(
    `INSERT INTO accounting.event_journals(tenant_id,source,line,business_date,debit,credit,amount,kind,outlet_id,original_debit,original_credit,version)
 SELECT $1,x.source,1,x.day,x.debit,x.credit,x.amount,x.kind,$2,x.original_debit,x.original_credit,x.version
 FROM jsonb_to_recordset($3::jsonb) x(source uuid,day date,debit text,credit text,amount numeric,kind text,original_debit text,original_credit text,version int)`,
    [tid, outlet, JSON.stringify(lines)],
  );
}
