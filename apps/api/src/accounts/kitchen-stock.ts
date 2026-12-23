import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import type { ReturnLine } from '@pos/backend-sales';
import type { Recipe } from '@pos/contracts';
import {
  type Operator,
  type KitchenStock,
  type ReturnAction,
  type SaleAction,
} from '@pos/backend-inventory';
import { periodOpen } from '@pos/backend-accounting';
import {
  check,
  type Motion,
  recipes,
  active,
  expand,
  catalog,
  consume,
  finishedGoods,
  round,
} from '@pos/backend-fnb';
import { moveStock } from './stock.js';
export function kitchenStock(db: EntityManager, a: Operator) {
  return async (moves: Motion[], businessDate: string, reason: string) => {
    if (!moves.length) return [];
    check(await periodOpen(db, a.tid, businessDate), 'Periode sudah ditutup.');
    const actions: (SaleAction | KitchenStock)[] = moves.map((x) => {
      const common = { requestId: x.id, variant: x.variant, quantity: x.qty.toFixed(6), reason };
      return x.kind === 'sale'
        ? { ...common, kind: 'sale', location: 'store' }
        : {
            ...common,
            kind: x.kind,
            location: x.location,
            value: x.value.toFixed(4),
            ...(x.source ? { source: x.source } : {}),
          };
    });
    const result = await moveStock(db, a, actions, { businessDate });
    check(!result.short.length, 'Stok bahan tidak mencukupi.');
    const rows = await db.query<{ id: string; value: number }[]>(
      'SELECT id,abs(amount)::float8 value FROM inventory.stock_movements WHERE id=ANY($1::uuid[])',
      [moves.map((x) => x.id)],
    );
    return moves.map((x) => {
      const r = rows.find((r) => r.id === x.id);
      check(r, 'Mutasi bahan tidak ditemukan.');
      return r.value;
    });
  };
}
export async function ordinarySale(
  db: EntityManager,
  a: Operator,
  lines: { id: string; variant: string; quantity: string }[],
  date: string,
  receipt: string,
) {
  const tree = active(await recipes(db, a.oid), date);
  const prepared = lines.filter(
    (x) => tree.has(x.variant) && tree.get(x.variant)?.mode !== 'batch',
  );
  const missing = lines.filter((x) => !tree.has(x.variant)).map((l) => l.variant);
  if (missing.length) {
    const unconfigured = await db.query<unknown[]>(
      "SELECT 1 FROM catalog.product_variants v JOIN catalog.products p ON p.id=v.product_id WHERE v.id=ANY($1::uuid[]) AND p.product_type IN ('composite','bundle') LIMIT 1",
      [missing],
    );
    check(!unconfigured.length, 'Paket atau racikan belum memiliki resep aktif.');
  }
  if (!prepared.length) return lines;
  const menu = await catalog(db, a.oid);
  const portions = prepared.map((l) => ({
    id: l.id,
    ...expand(tree, menu, l.variant, Number(l.quantity)),
  }));
  await consume(db, a.tid, portions, kitchenStock(db, a), date, receipt);
  return lines.filter((x) => !prepared.includes(x));
}

type Leg = {
  movement: string;
  variant: string;
  quantity: number;
  amount: number;
  versions: string[];
};
/**
 * Retur mengikuti mutasi jual aslinya. Racikan yang belum dibuat mengembalikan bahan. Retur rusak
 * hanya memuat barang jadi, karena bahan racikan sudah terpakai. Retur dikonsumsi tidak mengubah stok.
 */
export async function returnSale(
  db: EntityManager,
  a: Omit<Operator, 'owner'>,
  lines: ReturnLine[],
  reason: string,
  businessDate: string,
): Promise<ReadonlyMap<string, { cost: string; movements: string[] }>> {
  const actions: ReturnAction[] = [];
  const owners = new Map<string, string>();
  for (const l of lines) {
    if (l.condition === 'consumed') continue;
    const legs = await db.query<Leg[]>(
      `SELECT m.id movement,m.variant_id variant,(-m.delta)::float8 quantity,(-m.amount)::float8 amount,coalesce(c.versions,'{}') versions
 FROM inventory.valued_movements m LEFT JOIN fnb.consumption c ON c.movement=m.id
 WHERE m.kind='sale' AND m.id=ANY(ARRAY(SELECT movement FROM fnb.consumption WHERE item=$1)||$1::uuid)`,
      [l.item],
    );
    const damaged = l.condition === 'damaged';
    const versions = legs[0]?.versions ?? [];
    let goods: ReadonlyMap<string, number> | undefined;
    if (damaged && versions.length) {
      const used = await db.query<{ command: Recipe }[]>(
        'SELECT command FROM fnb.actions WHERE id=ANY($1::uuid[])',
        [versions],
      );
      goods = finishedGoods(
        new Map(used.map((r) => [r.command.variant, r.command])),
        l.variant,
        l.sold,
      );
    }
    for (const leg of legs) {
      const whole = goods ? Math.min(goods.get(leg.variant) ?? 0, leg.quantity) : leg.quantity;
      // Selisih kumulatif menjaga retur bertahap tepat sama dengan jumlah terjual.
      const quantity = round(
        round((whole * (l.before + l.quantity)) / l.sold) - round((whole * l.before) / l.sold),
      );
      if (quantity <= 0) continue;
      const requestId = randomUUID();
      owners.set(requestId, l.item);
      actions.push({
        kind: 'return',
        requestId,
        variant: leg.variant,
        location: 'store',
        quantity: quantity.toFixed(6),
        reason,
        cost: (leg.amount / leg.quantity).toFixed(6),
        damaged,
        source: leg.movement,
      });
    }
  }
  if (!actions.length) return new Map();
  await moveStock(db, { ...a, owner: false }, actions, { businessDate });
  const costs = await db.query<{ item: string; cost: string; movements: string[] }[]>(
    `SELECT o.item,sum(m.amount)::text cost,array_agg(m.id) movements FROM unnest($1::uuid[],$2::uuid[]) o(movement,item)
 JOIN inventory.valued_movements m ON m.id=o.movement GROUP BY o.item`,
    [[...owners.keys()], [...owners.values()]],
  );
  return new Map(costs.map((c) => [c.item, c]));
}
