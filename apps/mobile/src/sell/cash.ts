/**
 * Tombol uang cepat di layar Bayar tunai: uang pas lalu pembulatan ke atas ke kelipatan
 * Rp10.000, Rp50.000 dan Rp100.000 yang lebih besar dari total, tanpa duplikat.
 * Contoh: total Rp176.500 menjadi Uang pas, 180rb, 200rb.
 */
export function quickCash(total: number) {
  const picks = [...new Set([10000, 50000, 100000].map((step) => Math.ceil(total / step) * step))]
    .filter((v) => v > total)
    .sort((a, b) => a - b);
  return [
    { label: 'exact', value: total, exact: true },
    ...picks.map((value) => ({ label: String(value), value, exact: false })),
  ];
}

export function splitQr(total: string, qr: string, received: string) {
  const tendered = received || '0';
  if (![total, qr, tendered].every((v) => /^(0|[1-9]\d{0,14})$/.test(v))) return null;
  const cash = Number(total) - Number(qr);
  const change = Number(tendered) - cash;
  if (!Number(qr) || cash < 0 || change < 0 || (!cash && change)) return null;
  return { cash: String(cash), change: String(change), tendered };
}
