import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { replay } from '../domain/recost.js';
import { decimal, fixed, required } from '../domain/stock.js';
import type { Operator } from './mutate.js';

export type CostChange = { id: string; kind: string; date: string; amount: string };
export type BatchOutput = { movement: string; variant: string; date: string; amount: string };
export type RecostHooks = {
  /** Hari pertama setelah periode tertutup terakhir, atau null bila belum ada. */
  openFrom(): Promise<string | null>;
  /** Nilai hasil produksi terkini untuk batch yang bahannya terkoreksi. */
  batches(ids: string[]): Promise<BatchOutput[]>;
  journal(changes: CostChange[]): Promise<void>;
};
/** Varian yang perlu dihitung ulang sejak satu tanggal, atau sejak stoknya minus sebelum satu mutasi. */
export type Seed = { variant: string } & ({ from: string } | { incoming: string });
export type Corrections = { count: number; cost: string };

/** Satu hitung ulang per usaha. Ambil sebelum mengunci stok bila tanggalnya mundur. */
export const lockCosts = (db: EntityManager, tid: string) =>
  db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,91))', [tid]);

/** Awal rangkaian stok minus yang ditutup oleh mutasi masuk ini. */
async function shortSince(db: EntityManager, wid: string, variant: string, incoming: string) {
  const [row] = await db.query<{ day: string | null }[]>(
    `WITH r AS (SELECT id,business_date,row_number() OVER w n,sum(delta+transit) OVER w balance
 FROM inventory.stock_movements WHERE warehouse_id=$1 AND variant_id=$2 WINDOW w AS (ORDER BY created,id)),
 t AS (SELECT n FROM r WHERE id=$3)
 SELECT min(business_date)::text AS day FROM r,t WHERE r.n<t.n AND r.n>coalesce((SELECT max(x.n) FROM r x WHERE x.n<t.n AND x.balance>=0),0)`,
    [wid, variant, incoming],
  );
  return row?.day ?? null;
}

async function recostVariant(
  db: EntityManager,
  actor: Operator,
  wid: string,
  variant: string,
  from: string,
  open: string | null,
  costs: ReadonlyMap<string, bigint>,
  reason: string,
) {
  const keys = [actor.tid, wid, variant];
  await db.query(
    'SELECT 1 FROM inventory.stock_assets WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 FOR UPDATE',
    keys,
  );
  const days = await db.query<{ day: string; quantity: string; value: string }[]>(
    `SELECT business_date::text AS day,sum(delta+transit)::text quantity,sum(amount)::text value FROM inventory.valued_movements
 WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3 AND business_date<$4 GROUP BY 1 ORDER BY 1`,
    [...keys, from],
  );
  // Mundur ke awal hari terakhir yang saldonya utuh agar semua kekurangan punya mutasi asal.
  let state = { quantity: 0n, value: 0n };
  let start = { day: days[0]?.day ?? from, ...state };
  for (const [n, d] of days.entries()) {
    state = {
      quantity: state.quantity + fixed(d.quantity),
      value: state.value + fixed(d.value),
    };
    const day = days[n + 1]?.day ?? from;
    if ((open && day <= open) || (state.quantity >= 0n && state.value >= 0n))
      start = { day: open && day < open ? open : day, ...state };
  }
  if (open && start.day < open) start.day = open;
  const rows = await db.query<
    { id: string; kind: string; date: string; change: string; amount: string; source: string }[]
  >(
    `SELECT m.id,m.kind,m.business_date::text date,(m.delta+m.transit)::text change,m.amount::text amount,m.source
 FROM inventory.valued_movements m JOIN core.tenants t ON t.id=m.tenant_id
 WHERE m.tenant_id=$1 AND m.warehouse_id=$2 AND m.variant_id=$3 AND m.business_date>=$4 AND (m.delta+m.transit<>0 OR m.amount<>0)
 ORDER BY m.business_date,NOT (m.kind IN ('purchase','purchase_cost') AND (m.created AT TIME ZONE t.timezone)::date>m.business_date),m.created,m.id`,
    [...keys, start.day],
  );
  const changed = replay(
    rows.map((r) => ({ ...r, change: fixed(r.change), amount: fixed(r.amount) })),
    start,
    costs,
  );
  const changes: (CostChange & { movement: string; source: string | null })[] = [];
  let total = 0n;
  for (const r of rows) {
    const amount = changed.get(r.id);
    if (amount === undefined) continue;
    const delta = amount - fixed(r.amount);
    total += delta;
    changes.push({ ...r, id: randomUUID(), movement: r.id, amount: decimal(delta) });
  }
  if (!changes.length) return changes;
  const [asset] = await db.query<{ amount: string }[]>(
    'SELECT amount::text amount FROM inventory.stock_assets WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3',
    keys,
  );
  required(asset && fixed(asset.amount) + total >= 0n, 'Nilai persediaan hasil koreksi minus.');
  await db.query(
    `INSERT INTO inventory.cost_adjustments(tenant_id,id,movement,business_date,amount,reason,actor)
 SELECT $1,x.id,x.movement,x.day,x.amount,$2,$3 FROM unnest($4::uuid[],$5::uuid[],$6::date[],$7::numeric[]) x(id,movement,day,amount)`,
    [
      actor.tid,
      reason,
      actor.mid,
      changes.map((c) => c.id),
      changes.map((c) => c.movement),
      changes.map((c) => c.date),
      changes.map((c) => c.amount),
    ],
  );
  await db.query(
    'UPDATE inventory.stock_assets SET amount=amount+$4 WHERE tenant_id=$1 AND warehouse_id=$2 AND variant_id=$3',
    [...keys, decimal(total)],
  );
  return changes;
}

/**
 * Hitung ulang HPP pada periode terbuka tanpa mengubah mutasi lama. Bahan yang terkoreksi
 * meneruskan perubahan ke hasil produksinya, lalu ke penjualan hasil itu.
 */
export async function recost(
  db: EntityManager,
  actor: Operator,
  seeds: Seed[],
  reason: string,
  hooks: RecostHooks,
): Promise<Corrections> {
  if (!seeds.length) return { count: 0, cost: '0' };
  await lockCosts(db, actor.tid);
  const [warehouse] = await db.query<{ id: string }[]>(
    'SELECT id FROM core.warehouses WHERE tenant_id=$1 AND outlet_id=$2',
    [actor.tid, actor.oid],
  );
  required(warehouse, 'Gudang outlet tidak ditemukan.');
  const open = await hooks.openFrom();
  const queue = new Map<string, { from: string; costs: Map<string, bigint> }>();
  const add = (variant: string, from: string, cost?: [string, bigint]) => {
    const job = queue.get(variant) ?? { from, costs: new Map<string, bigint>() };
    if (from < job.from) job.from = from;
    if (cost) job.costs.set(...cost);
    queue.set(variant, job);
  };
  for (const s of seeds) {
    const from = 'from' in s ? s.from : await shortSince(db, warehouse.id, s.variant, s.incoming);
    if (from) add(s.variant, from);
  }
  const touched = new Set<string>();
  let cost = 0n;
  for (let n = 0; queue.size; n++) {
    required(
      n < 500,
      'Hitung ulang HPP tidak selesai. Periksa produksi yang saling memakai hasil.',
    );
    const [[variant, job]] = [...queue] as [[string, { from: string; costs: Map<string, bigint> }]];
    queue.delete(variant);
    const changes = await recostVariant(
      db,
      actor,
      warehouse.id,
      variant,
      job.from,
      open,
      job.costs,
      reason,
    );
    if (!changes.length) continue;
    await hooks.journal(changes);
    for (const c of changes) {
      touched.add(c.movement);
      if (c.kind === 'sale' || c.kind === 'return') cost -= fixed(c.amount);
    }
    const batches = changes.flatMap((c) => (c.kind === 'material' && c.source ? [c.source] : []));
    if (batches.length)
      for (const o of await hooks.batches([...new Set(batches)]))
        add(o.variant, o.date, [o.movement, fixed(o.amount)]);
  }
  return { count: touched.size, cost: decimal(cost) };
}
