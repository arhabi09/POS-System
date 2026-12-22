import {
  quantitySchema,
  stockAmount,
  productSchema,
  type Product,
  type Catalog,
} from '@pos/contracts';
import { blankProduct, blankVariant, byUnit } from './model';
const header = [
  'Grup',
  'Produk',
  'Kategori',
  'Jenis',
  'Varian',
  'SKU',
  'Satuan',
  'Isi',
  'Harga',
  'Internal',
  'Supplier',
  'Harga khusus',
  'Deskripsi',
  'Aktif',
  'Dijual',
  'Dibeli',
  'Stok',
  'Bahan',
  'Varian aktif',
  'Stok Toko',
  'Stok Gudang',
  'HPP per unit',
];
export function rows(data: Catalog) {
  return [
    header,
    ...data.products.flatMap((p, i) =>
      p.variants.flatMap((v) =>
        v.units.map((u) => [
          String(i + 1),
          p.name,
          data.categories.find((c) => c.id === p.category)?.name ?? '',
          p.type,
          v.name,
          v.sku,
          byUnit(data, u.unit),
          u.factor,
          u.price,
          u.internal,
          u.supplier.join(','),
          JSON.stringify(u.rules),
          p.description,
          ...[p.active, p.sellable, p.purchasable, p.tracked, p.ingredient, v.active].map((x) =>
            x ? '1' : '0',
          ),
          '',
          '',
          '',
        ]),
      ),
    ),
  ];
}
export async function download(data: Catalog) {
  const { default: write } = await import('write-excel-file/browser');
  await write(rows(data).map((row) => row.map((value) => ({ value, type: String })))).toFile(
    'katalog.xlsx',
  );
}
export function preview(data: Catalog, lines: unknown[][]) {
  const errors: string[] = [];
  const opening: {
    sku: string;
    location: 'store' | 'warehouse';
    quantity: string;
    cost: string;
  }[] = [];
  const groups = new Map<string, Product>();
  const firstRow = new Map<string, number>();
  const codes = new Set(
    data.products.flatMap((p) =>
      p.variants.flatMap((v) => v.units.flatMap((u) => [u.internal, ...u.supplier])),
    ),
  );
  const skus = new Set(data.products.flatMap((p) => p.variants.map((v) => v.sku)));
  if (!header.every((h, i) => lines[0]?.[i] === h || (i >= 19 && (lines[0]?.length ?? 0) === 19)))
    errors.push('Gunakan format hasil ekspor katalog.');
  for (const [i, line] of lines.slice(1).entries()) {
    const text = (k: number) => {
      const cell = line[k];
      return typeof cell === 'string' || typeof cell === 'number' ? String(cell).trim() : '';
    };
    const issue = (msg: string) => {
      errors.push(String(i + 2) + ' · ' + msg);
    };
    const unit = data.units.find((u) => u.code === text(6).toUpperCase());
    const category = data.categories.find((c) => c.name === text(2));
    if (!unit) issue('Satuan tidak terdaftar');
    if (!category && text(2)) issue('Kategori tidak terdaftar');
    const key = text(0) || 'row-' + String(i + 2);
    const p = groups.get(key) ?? {
      ...blankProduct(''),
      name: text(1),
      category: category?.id ?? null,
      type: (text(3) || 'standard') as Product['type'],
      variants: [],
      description: text(12),
      active: text(13) !== '0',
      sellable: text(14) !== '0',
      purchasable: text(15) !== '0',
      tracked: text(16) !== '0',
      ingredient: text(17) === '1',
    };
    if (
      p.name !== text(1) ||
      p.category !== (category?.id ?? null) ||
      p.type !== (text(3) || 'standard')
    )
      issue('Identitas produk berbeda dalam satu grup');
    const name = text(4) || 'Default',
      sku = text(5).toUpperCase();
    const v = p.variants.find((x) => x.name === name);
    if (!v && sku && skus.has(sku)) issue('SKU duplikat');
    if (v && v.sku !== sku) issue('SKU varian berbeda');
    for (const [index, location] of [
      [19, 'store'],
      [20, 'warehouse'],
    ] as const) {
      const quantity = text(index);
      if (!quantity || quantity === '0') continue;
      if (!sku || v || !p.tracked || !p.active || text(18) === '0')
        issue('Isi stok pada satuan dasar SKU aktif yang dilacak');
      else if (
        !quantitySchema.safeParse(quantity).success ||
        !stockAmount.safeParse(text(21)).success
      )
        issue('Periksa jumlah stok dan HPP per unit');
      else opening.push({ sku, location, quantity, cost: text(21) });
    }
    skus.add(sku);
    const variant = v ?? { ...blankVariant(''), sku, name, active: text(18) !== '0', units: [] };
    if (!v) p.variants.push(variant);
    const supplier = text(10)
      ? text(10)
          .split(',')
          .map((s) => s.trim())
      : [];
    for (const col of [9, 10])
      if (line[col] != null && typeof line[col] !== 'string') issue('Barcode harus berupa teks');
    for (const code of [text(9), ...supplier].filter(Boolean)) {
      if (codes.has(code)) issue('Barcode duplikat ' + code);
      codes.add(code);
    }
    try {
      variant.units.push({
        unit: unit?.id ?? '',
        price: text(8),
        factor: text(7) || '1',
        internal: text(9),
        supplier,
        rules: JSON.parse(
          text(11) || '[]',
        ) as Product['variants'][number]['units'][number]['rules'],
      });
    } catch {
      issue('Format harga khusus tidak valid');
    }
    if (!groups.has(key)) firstRow.set(key, i + 2);
    const check = productSchema.safeParse({ ...p, active: false });
    if (!check.success) issue(check.error.issues[0]?.path.join('.') || 'Periksa data produk');
    groups.set(key, p);
  }
  for (const [key, product] of groups)
    if (product.active && !product.variants.some((v) => v.active))
      errors.push(String(firstRow.get(key)) + ' · Produk memerlukan varian aktif');
  if (!groups.size || groups.size > 500) errors.push('Impor 1–500 produk per berkas.');
  if (data.limit && groups.size + data.products.length > data.limit)
    errors.push('Kuota produk terlampaui.');
  if (opening.length > 1000) errors.push('Maksimal 1.000 saldo awal per berkas.');
  return { errors, products: [...groups.values()], opening };
}
export async function read(data: Catalog, file: File) {
  const { readSheet } = await import('read-excel-file/browser');
  return preview(data, await readSheet(file));
}
