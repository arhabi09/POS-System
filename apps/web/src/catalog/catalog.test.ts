import { expect, it } from 'vitest';
import { type Catalog, packSchema } from '@pos/contracts';
import { barcodeHit, duplicateBarcode, blankProduct, combinations, variantsFrom } from './model';
import { preview, rows } from './sheet';

const id = '019b475d-6311-7226-94a1-78a7c6e843b2';
const catalog: Catalog = {
  products: [],
  limit: 500,
  categories: [],
  units: [{ id, name: 'Piece', code: 'PCS', fractional: false }],
};
function fixture() {
  const p = blankProduct(id);
  p.name = 'Kopi';
  const v = p.variants[0];
  if (!v) throw new Error('Varian default hilang');
  const u = v.units[0];
  if (!u) throw new Error('Satuan dasar hilang');
  v.sku = 'KOPI';
  Object.assign(u, { price: '12000', internal: 'P001', supplier: ['000123', '000321'] });
  return { p, v, u };
}
it('menghasilkan enam kombinasi tanpa menggandakan barcode dan SKU', () => {
  const { v } = fixture();
  const variants = variantsFrom(combinations('Merah, Biru; S, M, L'), v);
  expect(variants).toHaveLength(6);
  expect(variants[5]).toMatchObject({
    name: 'Biru / L',
    sku: '',
    units: [{ price: '12000', supplier: [], internal: '' }],
  });
});
it('menolak aturan harga yang ambigu tetapi membolehkan periode terpisah', () => {
  const { u } = fixture();
  const rule = {
    price: '10000',
    min: '10',
    group: 'all',
    outlet: null,
    start: null,
    end: '2026-12-18',
  };
  const test = (start: string) =>
    packSchema.safeParse({ ...u, rules: [rule, { ...rule, min: '10.0000', start, end: null }] })
      .success;
  expect(test('2026-12-18')).toBe(false);
  expect(test('2026-12-19')).toBe(true);
});
it('mempertahankan barcode teks, menandai duplikat dan kuota sebelum konfirmasi', () => {
  const { p } = fixture();
  const full = { ...catalog, products: [p], limit: 1 };
  const sheet = rows(full);
  expect(preview(catalog, sheet)).toEqual({ products: [p], errors: [], opening: [] });
  expect(preview(full, sheet).errors).toEqual(
    expect.arrayContaining([
      '2 · SKU duplikat',
      '2 · Barcode duplikat 000123',
      'Kuota produk terlampaui.',
    ]),
  );
  const invalid: unknown[][] = sheet;
  if (!invalid[1]) throw new Error('Baris kosong');
  invalid[1][10] = 123;
  expect(preview(catalog, invalid).errors).toContain('2 · Barcode harus berupa teks');
});
it('memvalidasi stok pada satuan dasar sebelum impor Excel', () => {
  const { p } = fixture();
  p.tracked = true;
  const sheet = rows({ ...catalog, products: [p] });
  const row = sheet[1];
  if (!row) throw new Error('Baris kosong');
  row[19] = '5';
  row[20] = '7';
  row[21] = '8000';
  const result = preview(catalog, sheet);
  expect(result.errors).toEqual([]);
  expect(result.opening.map((x) => x.location)).toEqual(['store', 'warehouse']);
  row[6] = 'SALAH';
  row[20] = '-1';
  expect(preview(catalog, sheet).errors).toEqual(
    expect.arrayContaining([
      '2 · Satuan tidak terdaftar',
      '2 · Periksa jumlah stok dan HPP per unit',
    ]),
  );
});

it('memilih satuan yang tepat dan mencegah duplikat lintas varian dan produk', () => {
  const { p, v, u } = fixture();
  p.id = id;
  v.units.push({ ...u, internal: 'BOX', supplier: ['001234'], factor: '12' });
  expect(barcodeHit([p], ' 001234 ')?.pack.factor).toBe('12');
  expect(barcodeHit([p], '1234')).toBeUndefined();
  expect(duplicateBarcode([p], p)).toBeUndefined();
  const other = fixture().p;
  expect(duplicateBarcode([p], other)).toBe('P001');
  const box = v.units[1];
  if (!box) throw Error();
  box.supplier = ['000123'];
  expect(duplicateBarcode([], p)).toBe('000123');
});
