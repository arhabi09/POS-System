import type { ReceiptLookup } from '@pos/contracts';

export type Picks = Record<string, { quantity: number; damaged: boolean }>;

/** Baris refund untuk API: hanya jumlah > 0, kondisi layak jual atau rusak. */
export function refundLines(found: ReceiptLookup, picks: Picks) {
  return found.items
    .filter((i) => (picks[i.id]?.quantity ?? 0) > 0)
    .map((i) => ({
      item: i.id,
      quantity: String(picks[i.id]?.quantity ?? 0),
      condition: picks[i.id]?.damaged ? ('damaged' as const) : ('resellable' as const),
    }));
}

/** Perkiraan nominal refund: total baris asal (termasuk alokasi diskon dan pajak) per unit. */
export function refundEstimate(found: ReceiptLookup, lines: ReturnType<typeof refundLines>) {
  return lines.reduce((n, l) => {
    const i = found.items.find((x) => x.id === l.item);
    return n + (i ? (Number(i.total) * Number(l.quantity)) / Number(i.quantity) : 0);
  }, 0);
}
