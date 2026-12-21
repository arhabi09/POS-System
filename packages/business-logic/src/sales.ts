import Decimal from 'decimal.js';

import { canonicalJson } from './canonical';
import { calculateCart, discountOf, type CartInput } from './cart';
import { InvalidAmountError } from './money';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

function amount(value: string, positive = false, scale = 0) {
  if (!/^\d+(\.\d+)?$/.test(value)) throw new InvalidAmountError(value);
  const number = new D(value);
  if (number.dp() > scale || (positive && number.isZero())) throw new InvalidAmountError(value);
  return number;
}

function required(...values: (string | undefined)[]) {
  if (values.some((v) => !v?.trim())) throw new Error('Data transaksi belum lengkap.');
}

export type PrepaidLine = { lineId: string; quantity: string; total: string };
export type Delivery = { id: string; lineId: string; locationId: string; quantity: string };

/** Proyeksi satu pesanan lunas. Simpan mutasi dengan kunci unik ID penyerahan per pesanan. */
export function prepaidFulfillment(lines: PrepaidLine[], deliveries: Delivery[]) {
  const order = new Map<string, { quantity: Decimal; total: Decimal; delivered: Decimal }>();
  let advance = new D(0);
  if (!lines.length) throw new Error('Pesanan kosong.');
  for (const line of lines) {
    required(line.lineId);
    if (order.has(line.lineId)) throw new Error('Baris pesanan ganda.');
    const total = amount(line.total);
    advance = advance.plus(total);
    order.set(line.lineId, {
      quantity: amount(line.quantity, true, 6),
      total,
      delivered: new D(0),
    });
  }
  const seen = new Map<string, Delivery>();
  const movements = [];
  let remainingAdvance = advance;
  for (const delivery of deliveries) {
    required(delivery.id, delivery.locationId);
    const prev = seen.get(delivery.id);
    if (prev) {
      if (canonicalJson(prev) !== canonicalJson(delivery))
        throw new Error('Penyerahan bertentangan.');
      continue;
    }
    const line = order.get(delivery.lineId);
    if (!line) throw new Error('Baris pesanan tidak ditemukan.');
    const next = line.delivered.plus(amount(delivery.quantity, true, 6));
    if (next.gt(line.quantity)) throw new Error('Jumlah melebihi pesanan.');
    // Hitung selisih kumulatif agar sisa pembulatan habis saat penyerahan terakhir.
    const released = (qty: Decimal) => line.total.times(qty).div(line.quantity).floor();
    const applied = released(next).minus(released(line.delivered));
    remainingAdvance = remainingAdvance.minus(applied);
    line.delivered = next;
    seen.set(delivery.id, delivery);
    movements.push({ ...delivery, appliedAdvance: applied.toFixed() });
  }
  const remaining = Array.from(order, ([lineId, line]) => ({
    lineId,
    quantity: line.quantity.minus(line.delivered).toFixed(),
  }));
  const status: 'pending' | 'partially_fulfilled' | 'fulfilled' = !movements.length
    ? 'pending'
    : remaining.some((l) => l.quantity !== '0')
      ? 'partially_fulfilled'
      : 'fulfilled';
  return {
    advance: advance.toFixed(),
    remainingAdvance: remainingAdvance.toFixed(),
    remaining,
    status,
    movements,
  };
}

export function settleExchange(input: {
  orderId: string;
  returnId: string;
  replacementOrderId: string;
  reason: string;
  approvalId: string;
  online: boolean;
  paid: string;
  previouslyReturned: string;
  returnTotal: string;
  replacementTotal: string;
}) {
  required(input.orderId, input.returnId, input.replacementOrderId, input.reason, input.approvalId);
  if (!input.online) throw new Error('Retur memerlukan koneksi.');
  if (input.orderId === input.replacementOrderId)
    throw new Error('Penjualan pengganti harus berbeda.');
  const credit = amount(input.returnTotal, true);
  if (credit.plus(amount(input.previouslyReturned)).gt(amount(input.paid)))
    throw new Error('Retur melebihi sisa pembayaran.');
  const difference = amount(input.replacementTotal).minus(credit);
  return {
    ...input,
    collect: D.max(0, difference).toFixed(),
    refund: D.max(0, difference.neg()).toFixed(),
  };
}

export type IncentivePolicy = {
  enabled?: boolean;
  limit?: string;
  percent?: string;
  requireSupervisor?: boolean;
};

export type Incentive = {
  id: string;
  orderId: string;
  cashierId: string;
  recipient: string;
  reason: string;
  proofId: string;
  method: 'cash' | 'bank';
  amount: string;
  supervisorApprovalId?: string;
  organizationApprovalId?: string;
};

/** Izin, status transaksi dan ID persetujuan terverifikasi berasal dari server. */
export function directIncentive(
  policy: IncentivePolicy,
  context: {
    authorized: boolean;
    atCheckout: boolean;
    representsOrganization: boolean;
    paid: string;
  },
  payout: Incentive,
) {
  if (!policy.enabled || !context.authorized || !context.atCheckout)
    throw new Error('Insentif tidak diizinkan.');
  required(
    payout.id,
    payout.orderId,
    payout.cashierId,
    payout.recipient,
    payout.reason,
    payout.proofId,
    payout.method,
  );
  if (context.representsOrganization) required(payout.organizationApprovalId ?? '');
  if (policy.requireSupervisor) required(payout.supervisorApprovalId ?? '');
  const paid = amount(context.paid, true);
  const value = amount(payout.amount, true);
  if (policy.limit !== undefined && value.gt(amount(policy.limit)))
    throw new Error('Insentif melebihi batas nominal.');
  if (
    policy.percent !== undefined &&
    value.times(100).gt(paid.times(amount(policy.percent, false, 4)))
  )
    throw new Error('Insentif melebihi batas persentase.');
  return {
    receiptTotal: context.paid,
    expense: { ...payout },
    netFunds: paid.minus(value).toFixed(),
  };
}

export function incidentalLine(
  authorized: boolean,
  input: {
    id: string;
    serviceVariantId: string;
    description: string;
    price: string;
    quantity: string;
  },
) {
  if (!authorized) throw new Error('Tidak berizin membuat item insidental.');
  required(input.id, input.description, input.serviceVariantId);
  amount(input.price, true, 4);
  amount(input.quantity, true, 6);
  return {
    id: input.id,
    variantId: input.serviceVariantId,
    description: input.description.trim(),
    trackStock: false as const,
    price: input.price,
    quantity: input.quantity,
    discount: { kind: 'amount', value: '0' } as const,
  };
}

export type BuyGetPromotion = {
  id: string;
  lineId: string;
  buy: string;
  free: string;
  allowLineDiscount: boolean;
  allowOrderDiscount: boolean;
};

/** Jumlah baris sudah mencakup unit gratis. Diskon persen berlaku atas unit berbayar. */
export function promotionalCart(cart: CartInput, rules: BuyGetPromotion[]) {
  const byLine = new Map<string, BuyGetPromotion>();
  for (const rule of rules) {
    required(rule.id, rule.lineId);
    if (byLine.has(rule.lineId)) throw new Error('Hanya satu promo gratis per baris.');
    byLine.set(rule.lineId, rule);
  }
  const applied = [];
  const lines = [];
  for (const line of cart.lines) {
    const rule = byLine.get(line.id);
    if (!rule) {
      lines.push(line);
      continue;
    }
    byLine.delete(line.id);
    const free = amount(rule.free, true);
    const quantity = amount(line.quantity, true, 6);
    const units = quantity.div(amount(rule.buy, true).plus(free)).floor().times(free);
    if (units.isZero()) {
      lines.push(line);
      continue;
    }
    if (
      (!rule.allowLineDiscount && !amount(line.discount.value, false, 4).isZero()) ||
      (!rule.allowOrderDiscount && !amount(cart.discount.value, false, 4).isZero())
    )
      throw new Error('Kombinasi promo tidak diizinkan.');
    const price = amount(line.price, false, 4);
    const gross = price.times(quantity).round();
    const net = price.times(quantity.minus(units)).round();
    const extra = discountOf(net, line.discount);
    const saving = gross.minus(net);
    applied.push({ ...rule, units: units.toFixed(), saving: saving.toFixed() });
    lines.push({
      ...line,
      discount: { kind: 'amount' as const, value: saving.plus(extra).toFixed() },
    });
  }
  if (byLine.size) throw new Error('Baris promo tidak ditemukan.');
  return { applied, totals: calculateCart({ ...cart, lines }) };
}
