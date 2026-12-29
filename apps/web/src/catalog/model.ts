import {
  productSchema,
  type Catalog,
  type Product,
  type Variant,
  type Pack,
  type Session,
} from '@pos/contracts';
export type Active = NonNullable<Session['active']>;
export type Translate = (id: string, en: string) => string;
export const blankPack = (unit: string): Pack => ({
  unit,
  factor: '1',
  price: '',
  internal: '',
  supplier: [],
  rules: [],
});
export const blankVariant = (unit: string): Variant => ({
  name: 'Default',
  sku: '',
  active: true,
  units: [blankPack(unit)],
});
export const blankProduct = (unit: string): Product => ({
  version: 0,
  name: '',
  category: null,
  type: 'standard',
  description: '',
  tracked: true,
  active: true,
  sellable: true,
  purchasable: true,
  ingredient: false,
  variants: [blankVariant(unit)],
});
export function combinations(text: string) {
  let names = [''];
  for (const list of text.split(';')) {
    const values = Array.from(
      new Set(
        list
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    );
    if (!values.length || values.length * names.length > 250) return [];
    names = names.flatMap((name) => values.map((value) => (name ? name + ' / ' + value : value)));
  }
  return names;
}
export function variantsFrom(names: string[], base: Variant): Variant[] {
  return names.map((name) => ({
    name,
    sku: '',
    active: true,
    units: base.units.map((u) => ({ ...u, internal: '', supplier: [] })),
  }));
}
export const rupiah = (v: string) =>
  'Rp' +
  (v.split('.')[0] ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.') +
  (v.includes('.') ? ',' + String(v.split('.')[1]) : '');
export function byUnit(data: Catalog, unit?: string) {
  return data.units.find((u) => u.id === unit)?.code ?? '';
}
export function validate(product: Product) {
  const check = productSchema.safeParse(product);
  if (!check.success) {
    const issue = check.error.issues[0];
    return issue?.path.length
      ? 'Periksa ' + issue.path.join(' • ')
      : (issue?.message ?? 'Data tidak valid.');
  }
  return '';
}

export function barcodeHit(products: Product[], code: string) {
  const key = code.trim();
  if (!key) return;
  for (const product of products)
    for (const variant of product.variants)
      for (const pack of variant.units) {
        if (pack.internal.trim() === key || pack.supplier.some((s) => s.trim() === key))
          return { product, variant, pack };
      }
}
export function duplicateBarcode(products: Product[], draft: Product) {
  const used = new Set<string>();
  for (const p of products)
    if (!draft.id || p.id !== draft.id)
      for (const v of p.variants)
        for (const u of v.units)
          for (const code of [u.internal, ...u.supplier]) used.add(code.trim());
  for (const v of draft.variants)
    for (const u of v.units)
      for (const code of [u.internal, ...u.supplier]) {
        if (!code.trim()) continue;
        if (used.has(code.trim())) return code.trim();
        used.add(code.trim());
      }
}
