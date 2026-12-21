import { ConflictError, DomainError, NotFoundError } from '@pos/backend-shared-kernel';
import type { EntityManager } from 'typeorm';
import { approvalRequired, scaled, type CashPolicy, type CashRequest } from '../domain/policy.js';
import { insertDrawer, drawerExpected } from './drawer.js';

export type CashActor = { tid: string; oid: string; mid: string; owner: boolean };
export type CashJournal = (
  source: string,
  date: string,
  kind: 'expense' | 'deposit',
  amount: string,
) => Promise<boolean>;

export async function saveCashPolicy(db: EntityManager, a: CashActor, policy: CashPolicy) {
  await db.query(
    `INSERT INTO cash_management.cash_policies(tenant_id,outlet_id,policy,actor) VALUES($1,$2,$3,$4)
 ON CONFLICT (tenant_id,outlet_id) DO UPDATE SET policy=excluded.policy,actor=excluded.actor,updated_at=now()`,
    [a.tid, a.oid, policy, a.mid],
  );
  return policy;
}
async function validate(db: EntityManager, a: CashActor, input: CashRequest) {
  const [shift] = await db.query<{ date: string; cashier: string }[]>(
    `SELECT business_date::text date,coalesce(cashier,opened_by) cashier FROM sales.shifts
 WHERE id=$1 AND outlet_id=$2 AND status='open' FOR UPDATE`,
    [input.shift, a.oid],
  );
  if (!shift || (!a.owner && shift.cashier !== a.mid))
    throw new DomainError('CASH_SHIFT', 'Shift tidak aktif atau bukan tugas Anda.');
  if (scaled(await drawerExpected(db, input.shift)) < scaled(input.amount))
    throw new DomainError('CASH_BALANCE', 'Saldo laci tidak cukup.');
  // Kunci aturan outlet sebelum membaca belanja semua shift, termasuk saat persetujuan.
  const [row] = await db.query<{ policy: CashPolicy }[]>(
    'SELECT policy FROM cash_management.cash_policies WHERE outlet_id=$1 FOR UPDATE',
    [a.oid],
  );
  const [total] = await db.query<{ spent: string }[]>(
    `SELECT coalesce(sum(m.amount),0)::text spent FROM cash_management.drawer_movements m
 JOIN sales.shifts s ON s.id=m.shift_id LEFT JOIN cash_management.cash_decisions d ON d.movement_id=m.id
 LEFT JOIN cash_management.cash_requests r ON r.id=d.request_id
 WHERE s.outlet_id=$1 AND m.business_date=$2 AND m.kind='out' AND r.kind IS DISTINCT FROM 'deposit'`,
    [a.oid, shift.date],
  );
  return {
    date: shift.date,
    pending: approvalRequired(input, row?.policy ?? null, total?.spent ?? '0'),
  };
}
async function post(
  db: EntityManager,
  a: CashActor,
  input: CashRequest,
  date: string,
  actor: string,
  reason: string,
  journal: CashJournal,
) {
  const [row] = await db.query<{ id: string }[]>('SELECT uuidv7() id');
  if (!row) throw new Error('ID mutasi tidak tersedia.');
  await insertDrawer(db, a.tid, {
    id: row.id,
    actor,
    shift: input.shift,
    kind: 'out',
    amount: input.amount,
    reason: input.reason,
    businessDate: date,
  });
  if (!(await journal(row.id, date, input.kind, input.amount)))
    throw new DomainError('CASH_PERIOD', 'Periode akuntansi sudah ditutup.');
  await db.query(
    `INSERT INTO cash_management.cash_decisions(tenant_id,request_id,actor,accepted,reason,movement_id)
 VALUES($1,$2,$3,true,$4,$5)`,
    [a.tid, input.id, a.mid, reason, row.id],
  );
  return { id: input.id, status: 'posted' };
}
export async function requestCash(
  db: EntityManager,
  a: CashActor,
  input: CashRequest,
  journal: CashJournal,
) {
  const { date, pending } = await validate(db, a, input);
  const expense = input.kind === 'expense' ? input : null;
  const inserted = await db.query<unknown[]>(
    `INSERT INTO cash_management.cash_requests(tenant_id,id,outlet_id,shift_id,business_date,kind,amount,reason,category,recipient,proof,actor)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,decode($11,'base64'),$12) ON CONFLICT DO NOTHING RETURNING id`,
    [
      a.tid,
      input.id,
      a.oid,
      input.shift,
      date,
      input.kind,
      input.amount,
      input.reason,
      expense?.category,
      expense?.recipient,
      expense?.proof,
      a.mid,
    ],
  );
  if (!inserted.length) throw new ConflictError('CASH_DUPLICATE', 'ID pengajuan sudah digunakan.');
  if (pending) return { id: input.id, status: 'pending' };
  return post(db, a, input, date, a.mid, 'Di bawah ambang persetujuan', journal);
}
export async function decideCash(
  db: EntityManager,
  a: CashActor,
  id: string,
  accept: boolean,
  reason: string,
  journal: CashJournal,
) {
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,25))', [a.tid + id]);
  const [input] = await db.query<(CashRequest & { actor: string })[]>(
    `SELECT id,shift_id shift,kind,amount::text,reason,category,recipient,actor,
 encode(proof,'base64') proof FROM cash_management.cash_requests WHERE outlet_id=$1 AND id=$2`,
    [a.oid, id],
  );
  if (!input) throw new NotFoundError('CASH_MISSING', 'Pengajuan tidak ditemukan.');
  const [done] = await db.query<unknown[]>(
    'SELECT 1 FROM cash_management.cash_decisions WHERE request_id=$1',
    [id],
  );
  if (done) throw new ConflictError('CASH_DECIDED', 'Pengajuan sudah diproses.');
  if (!accept) {
    await db.query(
      'INSERT INTO cash_management.cash_decisions(tenant_id,request_id,actor,accepted,reason) VALUES($1,$2,$3,false,$4)',
      [a.tid, id, a.mid, reason],
    );
    return { id, status: 'rejected' };
  }
  if (input.actor === a.mid)
    throw new DomainError('CASH_SELF', 'Konfirmasi memerlukan orang lain.');
  const { date } = await validate(db, a, input);
  return post(db, a, input, date, input.actor, reason, journal);
}

export async function cashRequests(db: EntityManager, oid: string, date: string, actor?: string) {
  return db.query<
    {
      id: string;
      kind: string;
      amount: string;
      reason: string;
      actor: string;
      shift: string;
      proof: string | null;
      accepted: boolean | null;
      category: string | null;
      recipient: string | null;
    }[]
  >(
    `SELECT r.id,r.kind,r.amount::text,r.reason,r.actor,r.shift_id shift,r.category,r.recipient,
 replace(encode(r.proof,'base64'),chr(10),'') proof,d.accepted,d.actor reviewer,d.reason decision
 FROM cash_management.cash_requests r LEFT JOIN cash_management.cash_decisions d ON r.id=d.request_id
 WHERE r.outlet_id=$1 AND r.business_date=$2 AND ($3::uuid IS NULL OR r.actor=$3) ORDER BY r.created_at`,
    [oid, date, actor ?? null],
  );
}

/** Batasi proyeksi staf ke laci yang sedang ditugaskan dan pengajuan sendiri. */
export async function assignedCash(db: EntityManager, a: CashActor, date: string) {
  const shifts = await db.query<{ id: string }[]>(
    "SELECT id FROM sales.shifts WHERE outlet_id=$1 AND business_date=$2 AND status='open' AND coalesce(cashier,opened_by)=$3",
    [a.oid, date, a.mid],
  );
  const drawers = await Promise.all(
    shifts.map(async (s) => ({ id: s.id, expected: await drawerExpected(db, s.id) })),
  );
  return { drawers, rows: await cashRequests(db, a.oid, date, a.mid) };
}
