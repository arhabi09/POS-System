import { quote, type SnapshotItem } from '@pos/business-logic';
import type { Offer } from '@pos/contracts';

export type Tile = {
  item: SnapshotItem;
  /** Penawaran satuan dasar untuk jumlah 1, dipakai saat kartu diketuk. */
  offers: Offer[];
  stock: number | undefined;
  tone: 'none' | 'ok' | 'low' | 'out';
};
/** Stok Toko di bawah atau sama dengan batas ini ditandai menipis. */
export const LOW_STOCK = 5;

/**
 * Grid katalog layar Jual dari snapshot lokal: kategori, filter kategori dan kata kunci,
 * harga satuan dasar dan label stok Toko.
 */
export function catalogView(
  items: SnapshotItem[],
  stock: { variant: string; available: string }[],
  filter: { category: string | null; query: string; outlet: string; date: string },
) {
  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'id'),
  );
  const available = new Map(stock.map((s) => [s.variant, Number(s.available)]));
  const q = filter.query.trim().toLowerCase();
  const tiles: Tile[] = [];
  for (const item of items) {
    if (filter.category && item.category !== filter.category) continue;
    const barcode = item.units.some((u) => isCode(u, filter.query.trim()));
    if (
      q &&
      !barcode &&
      ![item.name, item.variant, item.sku, item.category].some((t) => t.toLowerCase().includes(q))
    )
      continue;
    // Sama dengan penawaran searchItems, tetapi untuk setiap satuan barang ini tanpa kata kunci.
    const offers: Offer[] = item.units.map((u) => ({
      name: item.name,
      variant: item.variant,
      sku: item.sku,
      unit: u.code,
      baseUnit: item.units[0]?.code ?? u.code,
      unitId: u.unit,
      variantId: item.variantId,
      fractional: u.fractional ?? false,
      ...quote(u, { quantity: '1', outlet: filter.outlet, group: 'all' }, filter.date),
    }));
    if (!offers.length) continue;
    const left = available.get(item.variantId);
    tiles.push({
      item,
      offers,
      stock: left,
      tone: left === undefined ? 'none' : left <= 0 ? 'out' : left <= LOW_STOCK ? 'low' : 'ok',
    });
  }
  return { categories, tiles };
}

const isCode = (u: SnapshotItem['units'][number], code: string) =>
  !!code && (u.internal === code || u.supplier.includes(code));

/** Cari barang dan satuan yang barcode internal atau pemasoknya persis sama dengan kode pindaian. */
export function findBarcode(items: SnapshotItem[], code: string) {
  const value = code.trim();
  for (const item of items) {
    const unit = item.units.findIndex((u) => isCode(u, value));
    if (unit >= 0) return { item, unit };
  }
  return undefined;
}
