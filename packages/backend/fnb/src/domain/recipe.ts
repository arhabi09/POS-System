import { portionsFor } from '@pos/business-logic';
import type { Recipe, KitchenCommand, KitchenLine } from '@pos/contracts';
import { DomainError } from '@pos/backend-shared-kernel';
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new DomainError('KITCHEN_INVALID', message);
}
export const round = (n: number) => Math.round(n * 1e6) / 1e6;
export function active(recipes: Recipe[], date: string) {
  const result = new Map<string, Recipe>();
  for (const r of recipes)
    if (
      r.effective <= date &&
      (!result.has(r.variant) || (result.get(r.variant)?.effective ?? '') < r.effective)
    )
      result.set(r.variant, r);
  return result;
}
export function validate(recipes: Recipe[], next: Recipe) {
  check(
    !recipes.some((r) => r.variant === next.variant && r.effective === next.effective),
    'Versi tanggal ini sudah ada.',
  );
  check(
    new Set(next.options.map((x) => x.name)).size === next.options.length,
    'Nama modifier berulang.',
  );
  for (const x of next.options)
    check(
      next.options.every(
        (y) => y.group !== x.group || (y.max === x.max && y.required === x.required),
      ),
      'Aturan grup harus sama.',
    );
  const all = [...recipes, next];
  for (const date of new Set(
    all.filter((x) => x.effective >= next.effective).map((x) => x.effective),
  )) {
    const tree = active(all, date),
      visited = new Set<string>(),
      stack = new Set<string>();
    function visit(key: string) {
      check(!stack.has(key), 'Siklus resep tidak diizinkan.');
      const r = tree.get(key);
      if (!r || visited.has(key)) return;
      stack.add(key);
      for (const x of [...r.materials, ...r.options.flatMap((o) => o.changes)])
        if (x.qty > 0) visit(x.variant);
      stack.delete(key);
      visited.add(key);
    }
    visit(next.variant);
  }
}
export function expand(...args: Parameters<typeof portionsFor>) {
  try {
    return portionsFor(...args);
  } catch (e) {
    throw new DomainError('KITCHEN_INVALID', e instanceof Error ? e.message : 'Periksa resep.');
  }
}
export function split(
  items: KitchenLine[],
  total: number,
  c: Extract<KitchenCommand, { type: 'split' }>,
) {
  let groups: string[][] = [],
    amounts: number[];
  if (c.method === 'items') {
    groups = c.groups ?? [];
    const keys = groups.flat();
    check(
      keys.length === items.length &&
        new Set(keys).size === items.length &&
        items.every((i) => keys.includes(i.id)),
      'Setiap item harus ditagih tepat sekali.',
    );
    amounts = groups.map((ids) =>
      items.filter((i) => ids.includes(i.id)).reduce((s, i) => s + i.total, 0),
    );
  } else if (c.method === 'equal') {
    const n = c.count ?? 0;
    amounts = Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
  } else amounts = c.amounts ?? [];
  check(
    amounts.length >= 2 &&
      amounts.every((x) => x > 0) &&
      amounts.reduce((s, x) => s + x, 0) === total,
    'Jumlah bagian tidak sesuai tagihan.',
  );
  return amounts.map((amount, i) => ({ amount, items: groups[i] ?? [], paid: false }));
}
/** Barang jadi di dalam paket, tanpa bahan yang dipakai membuat racikan. */
export function finishedGoods(tree: ReadonlyMap<string, Recipe>, variant: string, qty: number) {
  const goods = new Map<string, number>();
  const add = (key: string, count: number) => {
    const recipe = tree.get(key);
    if (!recipe || recipe.mode === 'batch') goods.set(key, round((goods.get(key) ?? 0) + count));
    else if (recipe.mode === 'bundle')
      for (const x of recipe.materials) add(x.variant, round(count * x.qty));
  };
  add(variant, qty);
  return goods;
}
