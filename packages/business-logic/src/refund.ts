import Decimal from 'decimal.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

/** Nilai baris struk asal. `total` mencakup layanan dan pajak. */
export type RefundLine = { quantity: string; total: string; service: string; tax: string };
/** Jumlah dan nilai baris yang sudah diretur sebelumnya. */
export type Returned = { quantity: string; amount: string; service: string; tax: string };

/**
 * Bagian retur dihitung dari selisih kumulatif. Retur terakhir menghabiskan sisa pembulatan,
 * setiap bagian tidak pernah negatif dan jumlahnya tidak melebihi total baris.
 */
export function refundPart(line: RefundLine, returned: Returned, quantity: string) {
  const sold = new D(line.quantity);
  const next = D.min(sold, new D(returned.quantity).plus(quantity));
  const upTo = (full: Decimal.Value) => new D(full).times(next).div(sold).round();
  const rest = (target: Decimal, before: Decimal.Value) => D.max(0, target.minus(before));

  const left = D.max(0, new D(line.total).minus(returned.amount));
  const tax = D.min(left, rest(upTo(line.tax), returned.tax));
  const service = D.min(left.minus(tax), rest(upTo(line.service), returned.service));
  const goods = new D(line.total).minus(line.service).minus(line.tax);
  const goodsDone = new D(returned.amount).minus(returned.service).minus(returned.tax);
  const goodsNext = D.min(goods, upTo(line.total).minus(upTo(line.service)).minus(upTo(line.tax)));
  // Penutupan terakhir mengambil seluruh sisa, termasuk selisih dari retur dengan aturan lama.
  const amount = next.equals(sold)
    ? left
    : D.min(left, tax.plus(service).plus(rest(goodsNext, goodsDone)));
  return { amount: amount.toFixed(0), service: service.toFixed(0), tax: tax.toFixed(0) };
}
