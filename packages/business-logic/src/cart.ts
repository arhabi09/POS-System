import Decimal from 'decimal.js';

import { InvalidAmountError } from './money';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
const PATTERN = /^\d+(\.\d+)?$/;

export type Discount = { kind: 'amount' | 'percent'; value: string };
export type CartInput = {
  lines: { id: string; price: string; quantity: string; discount: Discount }[];
  discount: Discount;
  serviceRate: string;
  taxRate: string;
  taxIncluded: boolean;
};
export type CartLineTotals = {
  id: string;
  gross: string;
  lineDiscount: string;
  orderDiscount: string;
  net: string;
  service: string;
  tax: string;
  total: string;
};
export type CartTotals = {
  lines: CartLineTotals[];
  subtotal: string;
  lineDiscount: string;
  orderDiscount: string;
  service: string;
  tax: string;
  total: string;
};

function num(value: string): Decimal {
  if (!PATTERN.test(value)) throw new InvalidAmountError(value);
  return new D(value);
}
const rupiah = (d: Decimal) => d.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
const text = (d: Decimal) => d.toFixed(0);

export function discountOf(base: Decimal, d: Discount): Decimal {
  const value = num(d.value);
  const amount = rupiah(d.kind === 'percent' ? base.times(value).div(100) : value);
  if (d.kind === 'percent' && value.greaterThan(100)) throw new InvalidAmountError(d.value);
  if (amount.greaterThan(base)) throw new InvalidAmountError(d.value);
  return amount;
}

/**
 * Bagi `total` sebanding `weights`, dibulatkan ke bawah per rupiah. Sisanya ke elemen terakhir yang
 * berbobot. Dengan `capped`, bagian tidak melebihi bobotnya dan sisa berlanjut ke elemen sebelumnya.
 */
export function allocate(total: Decimal, weights: Decimal[], capped = false): Decimal[] {
  const sum = weights.reduce((a, w) => a.plus(w), new D(0));
  const out = weights.map((w) =>
    sum.isZero() ? new D(0) : total.times(w).div(sum).toDecimalPlaces(0, Decimal.ROUND_DOWN),
  );
  let rest = out.reduce((a, part) => a.minus(part), total);
  for (let i = weights.length - 1; i >= 0 && rest.greaterThan(0); i--) {
    const weight = weights[i] ?? new D(0);
    const part = out[i] ?? new D(0);
    const extra = capped ? Decimal.min(rest, weight.minus(part)) : weight.isZero() ? 0 : rest;
    out[i] = part.plus(extra);
    rest = rest.minus(extra);
  }
  return out;
}

/**
 * Urutan: harga × jumlah, diskon baris, diskon transaksi proporsional, biaya layanan dari dasar
 * tanpa pajak, lalu pajak dari dasar ditambah layanan. Bila harga termasuk pajak, dasar = net × 100 / (100 + tarif).
 */
export function calculateCart(input: CartInput): CartTotals {
  const serviceRate = num(input.serviceRate);
  const taxRate = num(input.taxRate);
  const gross = input.lines.map((l) => rupiah(num(l.price).times(num(l.quantity))));
  const lineDiscount = input.lines.map((l, i) => discountOf(gross[i] ?? new D(0), l.discount));
  const afterLine = gross.map((g, i) => g.minus(lineDiscount[i] ?? 0));
  const subtotalAfterLine = afterLine.reduce((a, b) => a.plus(b), new D(0));
  const orderDiscount = allocate(discountOf(subtotalAfterLine, input.discount), afterLine, true);
  const net = afterLine.map((a, i) => a.minus(orderDiscount[i] ?? 0));
  const netTotal = net.reduce((a, b) => a.plus(b), new D(0));
  const base = input.taxIncluded ? rupiah(netTotal.times(100).div(taxRate.plus(100))) : netTotal;
  const service = rupiah(base.times(serviceRate).div(100));
  // Tanpa layanan, harga termasuk pajak tidak berubah, jadi total baris sama dengan harga bersihnya.
  const priceIsTotal = input.taxIncluded && serviceRate.isZero();
  const tax = priceIsTotal
    ? netTotal.minus(base)
    : rupiah(base.plus(service).times(taxRate).div(100));
  const total = base.plus(service).plus(tax);
  const lineBase = allocate(base, net, true);
  const lineService = allocate(service, net);
  const lineTax = priceIsTotal ? net.map((n, i) => n.minus(lineBase[i] ?? 0)) : allocate(tax, net);
  const sum = (xs: Decimal[]) => text(xs.reduce((a, b) => a.plus(b), new D(0)));
  return {
    lines: input.lines.map((l, i) => ({
      id: l.id,
      gross: text(gross[i] ?? new D(0)),
      lineDiscount: text(lineDiscount[i] ?? new D(0)),
      orderDiscount: text(orderDiscount[i] ?? new D(0)),
      net: text(net[i] ?? new D(0)),
      service: text(lineService[i] ?? new D(0)),
      tax: text(lineTax[i] ?? new D(0)),
      total: text((lineBase[i] ?? new D(0)).plus(lineService[i] ?? 0).plus(lineTax[i] ?? 0)),
    })),
    subtotal: sum(gross),
    lineDiscount: sum(lineDiscount),
    orderDiscount: sum(orderDiscount),
    service: text(service),
    tax: text(tax),
    total: text(total),
  };
}
