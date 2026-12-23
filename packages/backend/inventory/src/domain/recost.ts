import { scale } from './stock.js';

/** Mutasi satu varian menurut urutan berlakunya. `change` mencakup fisik dan transit. */
export type Entry = {
  id: string;
  kind: string;
  change: bigint;
  amount: bigint;
  /** Mutasi jual asal untuk retur, atau batch untuk bahan dan hasil produksi. */
  source: string | null;
};
type State = { quantity: bigint; value: bigint };
/** Nilai dibulatkan ke empat desimal seperti saat mutasi dicatat. */
const step = scale / 10000n;
const share = (value: bigint, part: bigint, whole: bigint) =>
  ((value * part + (whole * step) / 2n) / (whole * step)) * step;

/**
 * Hitung ulang rata-rata bergerak. Nilai masuk tetap, kecuali hasil produksi (`costs`) dan retur yang
 * mengikuti penjualan asalnya. Nilai keluar mengikuti rata-rata saat itu. Unit yang keluar saat stok
 * habis menerima biaya penerimaan berikutnya. Hasilnya hanya nilai yang berubah.
 */
export function replay(entries: Entry[], start: State, costs: ReadonlyMap<string, bigint>) {
  const recorded = new Map(entries.map((e) => [e.id, e]));
  function pass(known: ReadonlyMap<string, bigint>) {
    const next = new Map<string, bigint>();
    let { quantity, value } = start;
    // Kekurangan sebelum periode terbuka tidak punya mutasi yang boleh dikoreksi.
    const owed: { id: string | null; quantity: bigint }[] =
      quantity < 0n ? [{ id: null, quantity: -quantity }] : [];
    for (const e of entries) {
      let amount = costs.get(e.id) ?? e.amount;
      if (e.change < 0n) {
        const out = -e.change;
        const held = quantity > 0n ? quantity : 0n;
        amount = !held ? 0n : out >= held ? -value : -share(value, out, held);
        if (out > held) owed.push({ id: e.id, quantity: out - held });
        value += amount;
      } else if (e.change > 0n) {
        const sold = e.kind === 'return' && e.source ? recorded.get(e.source) : undefined;
        if (sold) {
          const shift = sold.amount - (known.get(sold.id) ?? sold.amount);
          const part = share(shift < 0n ? -shift : shift, e.change, -sold.change);
          amount += shift < 0n ? -part : part;
        }
        let left = e.change,
          rest = amount;
        while (left > 0n && owed[0]) {
          const debt = owed[0];
          const take = debt.quantity < left ? debt.quantity : left;
          const part = take === left ? rest : share(rest, take, left);
          if (debt.id) next.set(debt.id, (next.get(debt.id) ?? 0n) - part);
          else value += part;
          rest -= part;
          left -= take;
          debt.quantity -= take;
          if (!debt.quantity) owed.shift();
        }
        value += rest;
      } else if (amount) {
        if (amount < -value) amount = -value;
        value += amount;
      }
      next.set(e.id, amount);
      quantity += e.change;
    }
    return next;
  }
  // Retur dapat menutup kekurangan penjualannya sendiri, jadi ulangi sampai nilainya tetap.
  let result = pass(new Map());
  for (let n = 0; n < 100; n++) {
    const next = pass(result);
    const stable = entries.every((e) => next.get(e.id) === result.get(e.id));
    result = next;
    if (stable) break;
  }
  return new Map([...result].filter(([id, amount]) => amount !== recorded.get(id)?.amount));
}
