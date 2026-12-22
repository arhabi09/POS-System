import type { EntityManager } from 'typeorm';
import {
  applyStock,
  type Operator,
  type KitchenStock,
  type SaleAction,
} from '@pos/backend-inventory';
import { markVariantUsed } from '@pos/backend-catalog';
import { postStockJournal, periodOpen } from '@pos/backend-accounting';
import { check, type Motion, recipes, active, expand, catalog, consume } from '@pos/backend-fnb';
export function kitchenStock(db: EntityManager, a: Operator) {
  return async (moves: Motion[], businessDate: string, reason: string) => {
    if (!moves.length) return [];
    check(await periodOpen(db, a.tid, businessDate), 'Periode sudah ditutup.');
    const actions: (SaleAction | KitchenStock)[] = moves.map((x) => {
      const common = { requestId: x.id, variant: x.variant, quantity: x.qty.toFixed(6), reason };
      return x.kind === 'sale'
        ? { ...common, kind: 'sale', location: 'store' }
        : { ...common, kind: x.kind, location: x.location, value: x.value.toFixed(4) };
    });
    const result = await applyStock(
      db,
      a,
      actions,
      (id) => markVariantUsed(db, id),
      (id) => postStockJournal(db, id),
      { businessDate },
    );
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
