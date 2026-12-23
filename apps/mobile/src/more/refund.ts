import { refundPart } from '@pos/business-logic';
import type { ReceiptLookup, RefundCondition } from '@pos/contracts';

export type Picks = Record<string, { quantity: number; condition?: RefundCondition | undefined }>;

type Item = ReceiptLookup['items'][number];
/** Racikan yang sudah dibuat tidak bisa masuk stok, jadi pilihan rusak hanya untuk barang jadi. */
export const conditionsOf = (i: Pick<Item, 'prepared'>): RefundCondition[] =>
  i.prepared ? ['consumed', 'resellable'] : ['resellable', 'damaged', 'consumed'];
/** Kondisi terpilih; bawaan racikan adalah sudah dibuat agar stok bahan tidak bertambah keliru. */
export const conditionOf = (i: Pick<Item, 'prepared'>, picked?: RefundCondition) =>
  picked ?? conditionsOf(i)[0] ?? 'resellable';

/** Bulatkan ke 6 desimal (batas skema jumlah) agar selisih float tidak terkirim ke API. */
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** Jumlah sebagai teks tanpa notasi eksponen, maksimal 6 desimal. */
export const qtyText = (n: number) =>
  round6(n)
    .toFixed(6)
    .replace(/\.?0+$/, '');
/** Sisa yang masih bisa direfund untuk satu baris struk. */
export const refundable = (i: { quantity: string; refunded: string }) =>
  Math.max(0, round6(Number(i.quantity) - Number(i.refunded)));

/** Baris refund untuk API: hanya jumlah > 0 beserta kondisinya. */
export function refundLines(found: ReceiptLookup, picks: Picks) {
  return found.items
    .filter((i) => (picks[i.id]?.quantity ?? 0) > 0)
    .map((i) => ({
      item: i.id,
      quantity: qtyText(picks[i.id]?.quantity ?? 0),
      condition: conditionOf(i, picks[i.id]?.condition),
    }));
}

/** Nominal refund satu baris dengan pembulatan yang sama seperti server. */
export function lineRefund(i: Item, quantity: string) {
  const line = { quantity: i.quantity, total: i.total, service: '0', tax: '0' };
  const none = { quantity: '0', amount: '0', service: '0', tax: '0' };
  const amount = i.returned ?? refundPart(line, none, i.refunded).amount;
  return Number(refundPart(line, { ...none, quantity: i.refunded, amount }, quantity).amount);
}
/** Nominal refund seluruh baris, termasuk alokasi diskon dan pajak. */
export function refundEstimate(found: ReceiptLookup, lines: ReturnType<typeof refundLines>) {
  return lines.reduce((n, l) => {
    const i = found.items.find((x) => x.id === l.item);
    return n + (i ? lineRefund(i, l.quantity) : 0);
  }, 0);
}
