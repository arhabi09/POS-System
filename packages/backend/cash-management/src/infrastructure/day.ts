import type { EntityManager } from 'typeorm';
import { NotFoundError } from '@pos/backend-shared-kernel';
import type { CashActor } from './controls.js';

type Device = {
  device: string;
  pending: number;
  failed: number;
  stale: boolean;
  lastSync: string | null;
};
type Shift = {
  id: string;
  status: string;
  expected: string;
  counted: string | null;
  difference: string | null;
  suggestDeposit: boolean;
};
type Totals = {
  expense: string;
  deposit: string;
  safe: string;
  expected: string;
  digital: string;
  pending: string;
  unmatched: string;
};
export type CashDay = {
  outlet: string;
  date: string;
  shifts: Shift[];
  totals: Totals;
  unsynced: string[];
  provisional: boolean;
};

export function summarize(
  outlet: string,
  date: string,
  shifts: Shift[],
  totals: Totals,
  devices: Device[],
): CashDay {
  const unsynced = devices
    .filter((d) => d.pending || d.failed || d.stale || !d.lastSync)
    .map((d) => d.device);
  return {
    outlet,
    date,
    shifts,
    totals,
    unsynced,
    provisional: !!unsynced.length || shifts.some((s) => s.status === 'open' || s.counted === null),
  };
}

export async function cashDay(db: EntityManager, oid: string, date: string, devices: Device[]) {
  const [result] = await db.query<{ shifts: Shift[]; totals: Totals }[]>(
    `WITH movements AS (
 SELECT m.shift_id,m.kind,m.amount,r.kind purpose FROM cash_management.drawer_movements m
 JOIN sales.shifts s ON s.id=m.shift_id
 LEFT JOIN cash_management.cash_decisions d ON d.movement_id=m.id
 LEFT JOIN cash_management.cash_requests r ON r.id=d.request_id
 WHERE s.outlet_id=$1 AND m.business_date=$2
 ), balances AS (
 SELECT s.id,s.status,s.counted_total,s.opened_at,coalesce(sum(CASE WHEN m.kind IN ('out','refund') THEN -m.amount ELSE m.amount END),0) expected
 FROM sales.shifts s LEFT JOIN movements m ON s.id=m.shift_id WHERE s.outlet_id=$1 AND s.business_date=$2 GROUP BY s.tenant_id,s.id
 ), digital AS (
 SELECT p.amount,CASE WHEN p.method='transfer' THEN 0 ELSE p.amount-coalesce((SELECT sum(t.gross) FROM payment.settlements t WHERE t.payment_id=p.id AND t.settled<=$2),0) END pending
 FROM payment.payments p JOIN payment.reports o ON o.id=p.report_id AND o.tenant_id=p.tenant_id WHERE o.outlet_id=$1 AND p.business_date=$2 AND p.method<>'cash'
 )
 SELECT coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'status',status,'expected',trim_scale(expected)::text,'counted',trim_scale(counted_total)::text,
 'difference',trim_scale(counted_total-expected)::text,'suggestDeposit',status='open' AND expected>(SELECT (policy->>'drawerLimit')::numeric FROM cash_management.cash_policies WHERE outlet_id=$1) IS TRUE)
 ORDER BY opened_at,id) FROM balances),'[]') shifts,
 jsonb_build_object('expense',trim_scale(coalesce(sum(amount) FILTER(WHERE kind='out' AND purpose IS DISTINCT FROM 'deposit'),0))::text,
 'deposit',trim_scale(coalesce(sum(amount) FILTER(WHERE purpose='deposit'),0))::text,
 'safe',(SELECT trim_scale(coalesce(sum(r.amount),0))::text FROM cash_management.cash_requests r JOIN cash_management.cash_decisions d ON d.request_id=r.id
 WHERE r.outlet_id=$1 AND r.kind='deposit' AND d.accepted AND r.business_date<=$2),
 'expected',(SELECT trim_scale(coalesce(sum(expected),0))::text FROM balances),
 'digital',(SELECT trim_scale(coalesce(sum(amount),0))::text FROM digital),
 'pending',(SELECT trim_scale(coalesce(sum(pending),0))::text FROM digital),
 'unmatched',(SELECT trim_scale(coalesce(sum(b.amount-coalesce((SELECT sum(x.amount) FROM payment.matches x WHERE x.statement_id=b.id),0)),0))::text
 FROM payment.statements b WHERE b.outlet_id=$1 AND b.posted=$2)) totals FROM movements`,
    [oid, date],
  );
  if (!result) throw new Error('Rekap tidak tersedia.');
  return summarize(oid, date, result.shifts, result.totals, devices);
}

export async function closeCashDay(db: EntityManager, a: CashActor, report: CashDay) {
  const [row] = await db.query<{ id: string }[]>(
    `INSERT INTO cash_management.daily_closings(tenant_id,outlet_id,business_date,actor,report)
 VALUES($1,$2,$3,$4,$5) RETURNING id`,
    [a.tid, a.oid, report.date, a.mid, report],
  );
  return { id: row?.id, report };
}
export async function closedDay(db: EntityManager, oid: string, id: string) {
  const [row] = await db.query<{ report: CashDay }[]>(
    'SELECT report FROM cash_management.daily_closings WHERE outlet_id=$1 AND id=$2',
    [oid, id],
  );
  if (!row) throw new NotFoundError('CASH_CLOSING', 'Rekap tidak ditemukan.');
  return row.report;
}
