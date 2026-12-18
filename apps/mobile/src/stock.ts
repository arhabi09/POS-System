import type { Inventory, StockAction } from '@pos/contracts';

export type Transfer = Inventory['documents'][number];
/** Hanya request, receive dan cancel yang diterima API kasir. */
export type CashierAction = StockAction;

/** Permintaan dari Gudang ke Toko yang masih menunggu atau sedang dikirim. */
export function storeTransfers(inventory: Inventory, variant: string): Transfer[] {
  return inventory.documents.filter(
    (d) => d.variant === variant && d.kind === 'request' && d.location === 'warehouse',
  );
}

/** Ubah "1,5" menjadi "1.5"; kosong atau bukan angka positif menjadi undefined. */
export function amount(text: string): string | undefined {
  const value = text.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,6})?$/.test(value) || Number(value) <= 0) return undefined;
  return value;
}

export function requestStock(
  id: string,
  variant: string,
  quantity: string,
  reason: string,
): CashierAction {
  return { kind: 'request', requestId: id, variant, location: 'warehouse', quantity, reason };
}

export function receiveStock(id: string, transfer: Transfer, quantity: string): CashierAction {
  return {
    kind: 'receive',
    requestId: id,
    variant: transfer.variant,
    location: 'store',
    reference: transfer.id,
    quantity,
  };
}

export function cancelStock(id: string, transfer: Transfer): CashierAction {
  return {
    kind: 'cancel',
    requestId: id,
    variant: transfer.variant,
    location: transfer.location,
    reference: transfer.id,
  };
}
