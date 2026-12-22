type Ingredient = { variant: string; qty: number };
type Recipe = {
  id: string;
  mode: string;
  materials: Ingredient[];
  options: {
    group: string;
    name: string;
    max: number;
    required: boolean;
    price: number;
    changes: Ingredient[];
  }[];
};
type MenuItem = {
  variant: string;
  tracked: boolean;
  available: number;
  cost?: number;
  name: string;
};
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
const round = (n: number) => Math.round(n * 1e6) / 1e6;
export function portionsFor(
  tree: ReadonlyMap<string, Recipe>,
  menu: MenuItem[],
  variant: string,
  qty: number,
  options: string[] = [],
  preview = false,
) {
  const needs = new Map<string, number>(),
    versions = new Set<string>();
  let extra = 0,
    steps = 0;
  function add(key: string, count: number, root: boolean) {
    check(++steps <= 5000, 'Komposisi terlalu dalam.');
    const recipe = tree.get(key);
    const product = menu.find((x) => x.variant === key);
    check(product, 'Varian bahan tidak aktif.');
    if (recipe) versions.add(recipe.id);
    if (!recipe || recipe.mode === 'batch') {
      check(product.tracked, 'Bahan atau menu belum memiliki stok atau resep.');
      check(!root || !options.length, 'Modifier tidak tersedia.');
      needs.set(key, round((needs.get(key) ?? 0) + count));
      return;
    }
    const selected = root
      ? options.map((name) => {
          const x = recipe.options.find((o) => o.name === name);
          check(x, 'Modifier tidak tersedia.');
          return x;
        })
      : [];
    for (const o of recipe.options) {
      const n = selected.filter((x) => x.group === o.group).length;
      check(n <= o.max && (!root || preview || !o.required || n > 0), 'Periksa pilihan ' + o.group);
    }
    extra += selected.reduce((s, x) => s + x.price, 0);
    const local = new Map<string, number>();
    for (const x of [...recipe.materials, ...selected.flatMap((o) => o.changes)])
      local.set(x.variant, round((local.get(x.variant) ?? 0) + x.qty));
    for (const [k, q] of local) {
      check(q >= 0, 'Pengurangan melebihi takaran.');
      if (q) add(k, round(count * q), false);
    }
  }
  add(variant, qty, true);
  const ingredients: Ingredient[] = Array.from(needs, ([variant, qty]) => ({ variant, qty }));
  check(
    ingredients.length && ingredients.every((x) => x.qty > 0 && x.qty <= 1e10),
    'Takaran tidak valid.',
  );
  let capacity = Infinity,
    standard = 0,
    limit = '';
  for (const i of ingredients) {
    const m = menu.find((x) => x.variant === i.variant);
    check(m, 'Bahan tidak tersedia.');
    const portions = Math.max(0, Math.floor(round((m.available * qty) / i.qty)));
    if (portions < capacity) {
      capacity = portions;
      limit = m.name;
    }
    standard += (m.cost ?? 0) * i.qty;
  }
  return {
    ingredients,
    versions: [...versions],
    extra,
    capacity,
    limit,
    standard: round(standard),
  };
}
