import { subtractQuantity } from '@pos/business-logic';
/**
 * Stok tersedia di perangkat: saldo snapshot server terakhir dikurangi penjualan lokal yang belum
 * tersinkron (TDD 10). Varian tanpa saldo di snapshot tidak dilacak dan menghasilkan undefined.
 */
export function localAvailable(
  snapshot: { variant: string; available: string }[],
  pending: { variant: string; quantity: string }[],
) {
  const base = new Map(snapshot.map((s) => [s.variant, s.available]));
  for (const p of pending)
    if (base.has(p.variant))
      base.set(p.variant, subtractQuantity(base.get(p.variant) ?? '0', p.quantity));
  return (variant: string) => base.get(variant);
}

/** Sesi online tidak punya batas; sesi PIN offline berlaku sampai `validUntil`. */
export function canSell(validUntil: number | undefined, now: number) {
  return validUntil === undefined || now < validUntil;
}

/** INV-05: keputusan saat bayar menurut kebijakan stok minus outlet. */
export function stockDecision(
  policy: 'block' | 'allow' | 'allow_with_approval',
  short: boolean,
): 'allow' | 'block' | 'approve' {
  if (!short || policy === 'allow') return 'allow';
  return policy === 'block' ? 'block' : 'approve';
}
