import Decimal from 'decimal.js';
const Quantity = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export function baseQuantity(factor: string, count: string) {
  return decimal((fixed(factor) * fixed(count) + 500000n) / scale, 6);
}
export function addQuantity(a: string, b: string) {
  return new Quantity(a).plus(b).toFixed();
}
export function subtractQuantity(a: string, b: string) {
  return new Quantity(a).minus(b).toFixed();
}
export function stockShortage(needed: string, available: string) {
  return Quantity.max(0, new Quantity(needed).minus(Quantity.max(0, available))).toFixed();
}
export function incrementQuantity(value: string) {
  const [units, part] = value.split('.');
  return String(BigInt(units ?? '0') + 1n) + (part ? '.' + part : '');
}
/**
 * Jumlah untuk nominal tertentu, dibulatkan ke enam desimal. Harga dicari ulang sampai cocok dengan
 * jumlahnya karena ambang grosir dapat mengubah harga. Undefined bila tidak ada jumlah yang cocok.
 */
export function quantityForAmount(amount: string, priceOf: (quantity: string) => string) {
  let price = priceOf('1');
  for (let n = 0; n < 10; n++) {
    if (!Number(price)) return undefined;
    const quantity = new Quantity(amount).div(price).toDecimalPlaces(6).toFixed();
    if (!Number(quantity)) return undefined;
    const next = priceOf(quantity);
    if (new Quantity(next).eq(price)) return quantity;
    price = next;
  }
  return undefined;
}
const scale = 1000000n;
function fixed(s: string) {
  const [whole = '0', frac = ''] = s.split('.');
  return BigInt(whole) * scale + BigInt(frac.padEnd(6, '0').slice(0, 6));
}
function decimal(n: bigint, digits: number) {
  const text = n.toString().padStart(digits + 1, '0');
  const fraction = text.slice(-digits).replace(/0+$/, '');
  return text.slice(0, -digits) + (fraction ? '.' + fraction : '');
}

export type PriceRule = {
  min: string;
  price: string;
  outlet: string | null;
  group: string;
  start: string | null;
  end: string | null;
};
export type PricePack = { factor: string; price: string; rules: PriceRule[] };
export type QuoteInput = { quantity: string; outlet?: string | undefined; group: string };

/**
 * Harga per satuan untuk jumlah dan tanggal tertentu. Urutan prioritas: aturan outlet, lalu
 * golongan pelanggan, lalu ambang terbesar yang terpenuhi; tanpa aturan memakai harga dasar.
 */
export function quote(pack: PricePack, input: QuoteInput, date: string) {
  const quantity = fixed(input.quantity);
  const best = pack.rules
    .filter(
      (r) =>
        (!r.outlet || r.outlet === input.outlet) &&
        (r.group === 'all' || r.group === input.group) &&
        (!r.start || r.start <= date) &&
        (!r.end || r.end >= date) &&
        fixed(r.min) <= quantity,
    )
    .sort(
      (a, b) =>
        Number(!!b.outlet) - Number(!!a.outlet) ||
        Number(b.group !== 'all') - Number(a.group !== 'all') ||
        Number(fixed(b.min) - fixed(a.min)),
    )[0];
  const price = best?.price ?? pack.price;
  return {
    price,
    min: best?.min ?? '1',
    total: decimal((fixed(price) * quantity + 50000000n) / 100000000n, 4),
    baseQuantity: baseQuantity(pack.factor, input.quantity),
  };
}

export type SnapshotUnit = PricePack & {
  unit: string;
  code: string;
  fractional?: boolean;
  internal: string;
  supplier: string[];
};
export type SnapshotItem = {
  variantId: string;
  name: string;
  variant: string;
  sku: string;
  category: string;
  units: SnapshotUnit[];
};

/** Pencarian katalog lokal: barcode persis didahulukan, selain itu nama, varian, SKU atau kategori, maksimal 50. */
export function searchItems(
  items: SnapshotItem[],
  query: string,
  quantity: string,
  outlet: string,
  date: string,
) {
  const q = query.trim().toLowerCase();
  const exact: ReturnType<typeof offer>[] = [];
  const hits: ReturnType<typeof offer>[] = [];
  function offer(i: SnapshotItem, u: SnapshotUnit) {
    return {
      name: i.name,
      variant: i.variant,
      sku: i.sku,
      unit: u.code,
      baseUnit: i.units[0]?.code ?? u.code,
      unitId: u.unit,
      variantId: i.variantId,
      fractional: u.fractional ?? false,
      ...quote(u, { quantity, outlet, group: 'all' }, date),
    };
  }
  for (const i of items) {
    const general = [i.name, i.variant, i.sku, i.category].some((t) => t.toLowerCase().includes(q));
    for (const u of i.units) {
      if (u.internal === query.trim() || u.supplier.includes(query.trim())) exact.push(offer(i, u));
      else if (general && hits.length < 50) hits.push(offer(i, u));
    }
  }
  return exact.length ? exact : hits;
}
