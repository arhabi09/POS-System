import { DomainError } from '@pos/backend-shared-kernel';
import type { Place, StockAction } from '@pos/contracts';
export const scale = 1000000n;
export const opposite = (p: Place): Place => (p === 'store' ? 'warehouse' : 'store');
export function fixed(text: string) {
  const [a = '0', b = ''] = text.replace(/^-/, '').split('.');
  return (BigInt(a) * scale + BigInt(b.padEnd(6, '0'))) * (text.startsWith('-') ? -1n : 1n);
}
export function decimal(n: bigint) {
  const s = (n < 0n ? -n : n).toString().padStart(7, '0');
  const fraction = s.slice(-6).replace(/0+$/, '');
  return (n < 0n ? '-' : '') + s.slice(0, -6) + (fraction ? '.' + fraction : '');
}
export function required(ok: unknown, message: string): asserts ok {
  if (!ok) throw new DomainError('INVENTORY_INVALID_STATE', message);
}
/** Aksi internal modul penjualan, tidak diterima dari API stok. */
export type SaleAction = {
  kind: 'sale';
  requestId: string;
  variant: string;
  location: 'store';
  quantity: string;
  reason: string;
};
/** Retur penjualan: barang kembali ke Toko dengan HPP asli per unit, rusak dipisahkan. */
export type ReturnAction = {
  kind: 'return';
  requestId: string;
  variant: string;
  location: 'store';
  quantity: string;
  reason: string;
  cost: string;
  damaged: boolean;
  /** Mutasi jual asalnya. */
  source?: string;
};
export type PurchaseAction = {
  kind: 'purchase' | 'purchase_return' | 'purchase_cost';
  requestId: string;
  variant: string;
  location: Place;
  quantity: string;
  damage: string;
  reason: string;
  value: string;
  receipt?: string;
};
export type KitchenStock = {
  kind: 'kitchen_hold' | 'kitchen_release' | 'kitchen_waste' | 'material' | 'produce';
  requestId: string;
  variant: string;
  location: Place;
  quantity: string;
  reason: string;
  value: string;
  /** Batch produksi untuk bahan dan hasil. */
  source?: string;
};
export type AnyAction = KitchenStock | PurchaseAction | StockAction | SaleAction | ReturnAction;
export type Balance = { physical: bigint; reserved: bigint; damaged: bigint };
export const available = (b: Balance) => b.physical - b.reserved - b.damaged;
export function suggestion(
  b: Balance,
  minimum: bigint,
  target: bigint,
  incoming: bigint,
  source: Balance,
) {
  const low = target > 0n && available(b) <= minimum;
  const need = target - available(b) - incoming;
  return {
    low,
    suggested: decimal(
      !low || need <= 0n ? 0n : need > available(source) ? available(source) : need,
    ),
  };
}
export type Doc = {
  kind: 'request' | 'reserve' | 'count';
  status: 'pending' | 'sent';
  remaining: string;
  difference: string;
  cost: string | null;
  reason: string;
  location: Place;
  actor: string;
};
export function movement(a: AnyAction, b: Balance, total: bigint, value: bigint, doc?: Doc) {
  const qty = 'quantity' in a ? fixed(a.quantity) : 0n;
  let delta = 0n,
    reserved = 0n,
    damaged = 0n,
    transit = 0n;
  let status: 'done' | 'cancelled' | 'sent' | undefined;
  let remaining = doc ? fixed(doc.remaining) : 0n;
  if ('reference' in a) {
    required(
      doc && a.location === (a.kind === 'receive' ? opposite(doc.location) : doc.location),
      'Dokumen atau lokasi tidak sesuai.',
    );
    switch (a.kind) {
      case 'send':
        required(
          doc.kind === 'request' && doc.status === 'pending',
          'Permintaan tidak menunggu pengiriman.',
        );
        reserved = -remaining;
        delta = -remaining;
        transit = remaining;
        status = 'sent';
        break;
      case 'receive':
        required(
          doc.kind === 'request' && doc.status === 'sent' && qty <= remaining,
          'Jumlah melebihi sisa kiriman.',
        );
        delta = qty;
        transit = -qty;
        remaining -= qty;
        status = remaining ? 'sent' : 'done';
        break;
      case 'cancel':
        required(
          doc.kind !== 'count' && doc.status === 'pending',
          'Dokumen tidak bisa dibatalkan.',
        );
        reserved = -remaining;
        status = 'cancelled';
        remaining = 0n;
        break;
      case 'approve':
      case 'reject':
        required(doc.kind === 'count' && doc.status === 'pending', 'Opname sudah diproses.');
        if (a.kind === 'approve') delta = fixed(doc.difference);
        status = a.kind === 'approve' ? 'done' : 'cancelled';
        remaining = 0n;
        break;
    }
  } else {
    switch (a.kind) {
      case 'purchase':
        delta = qty;
        damaged = fixed(a.damage);
        break;
      case 'purchase_return':
        delta = -qty;
        damaged = -fixed(a.damage);
        break;
      case 'kitchen_hold':
        reserved = qty;
        break;
      case 'kitchen_release':
        reserved = -qty;
        break;
      case 'material':
      case 'kitchen_waste':
        delta = -qty;
        break;
      case 'produce':
      case 'opening':
      case 'in':
        delta = qty;
        break;
      case 'return':
        delta = qty;
        if (a.damaged) damaged = qty;
        break;
      case 'out':
      case 'sale':
        delta = -qty;
        break;
      case 'damage':
        damaged = qty;
        break;
      case 'restore':
        damaged = -qty;
        break;
      case 'reserve':
      case 'request':
        reserved = qty;
        break;
    }
  }
  const next = {
    physical: b.physical + delta,
    reserved: b.reserved + reserved,
    damaged: b.damaged + damaged,
  };
  const short = a.kind === 'sale' && available(next) < 0n;
  if (
    (available(next) < 0n &&
      a.kind !== 'sale' &&
      a.kind !== 'purchase' &&
      a.kind !== 'purchase_cost') ||
    next.damaged < 0n ||
    next.reserved < 0n
  )
    throw new DomainError(
      'INVENTORY_INSUFFICIENT_STOCK',
      'Stok tersedia atau jumlah rusak tidak mencukupi.',
    );
  const change = delta + transit;
  let amount = 0n;
  if (a.kind === 'purchase' || a.kind === 'produce') amount = fixed(a.value);
  else if (a.kind === 'purchase_cost') {
    amount = total > 0n ? fixed(a.value) : 0n;
    if (amount < -value) amount = -value;
  } else if (a.kind === 'sale') {
    // Stok kurang tetap dijual (opsi A). Nilai keluar tidak melebihi nilai persediaan tersisa.
    const abs = -change;
    amount =
      total <= 0n
        ? 0n
        : -(abs >= total ? value : ((value * abs + total * 50n) / (total * 100n)) * 100n);
  } else if (change !== 0n) {
    const cost = 'cost' in a ? a.cost : doc?.cost;
    if (change > 0n && cost != null)
      amount = ((change * fixed(cost) + scale * 50n) / (scale * 100n)) * 100n;
    else {
      required(total > 0n, 'Isi biaya satuan untuk penambahan stok tanpa saldo.');
      const abs = change < 0n ? -change : change;
      amount = ((value * abs + total * 50n) / (total * 100n)) * 100n * (change < 0n ? -1n : 1n);
    }
  }
  return { delta, reserved, damaged, transit, amount, status, remaining, short };
}
