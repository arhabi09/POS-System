import { expect, it } from 'vitest';
import { refundPart, type Returned } from './refund';

const none: Returned = { quantity: '0', amount: '0', service: '0', tax: '0' };
/** Retur bertahap; hasilnya setiap bagian dan jumlah kumulatifnya. */
function returnAll(line: Parameters<typeof refundPart>[0], steps: string[], start = none) {
  let done = start;
  const parts = steps.map((quantity) => {
    const part = refundPart(line, done, quantity);
    done = {
      quantity: String(Number((Number(done.quantity) + Number(quantity)).toFixed(6))),
      amount: String(Number(done.amount) + Number(part.amount)),
      service: String(Number(done.service) + Number(part.service)),
      tax: String(Number(done.tax) + Number(part.tax)),
    };
    return part;
  });
  return { parts, done };
}

it('mengembalikan pajak dan layanan sampai rupiah terakhir', () => {
  const line = { quantity: '3', total: '115', service: '5', tax: '10' };
  const { parts, done } = returnAll(line, ['1', '1', '1']);
  expect(parts.map((p) => p.tax)).toEqual(['3', '4', '3']);
  expect(done).toEqual({ quantity: '3', amount: '115', service: '5', tax: '10' });
});

it('tidak menghasilkan bagian negatif dan selalu habis', () => {
  const wrong: unknown[] = [];
  let seed = 11;
  const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let n = 0; n < 500; n++) {
    const count = 1 + next(12);
    const [net, service, tax] = [next(40), next(8), next(8)];
    const line = {
      quantity: String(count),
      total: String(net + service + tax),
      service: String(service),
      tax: String(tax),
    };
    const { parts, done } = returnAll(line, Array<string>(count).fill('1'));
    const { service: s, tax: t, amount, quantity } = done;
    if (
      parts.some((p) => {
        const [a, b, c] = [Number(p.amount), Number(p.service), Number(p.tax)];
        return b < 0 || c < 0 || a - b - c < 0;
      }) ||
      [quantity, amount, s, t].join() !== [line.quantity, line.total, line.service, line.tax].join()
    )
      wrong.push({ line, parts });
  }
  expect(wrong).toEqual([]);
  // CI menguji semua paket bersamaan dan jauh lebih lambat.
}, 20_000);

it('menghitung jumlah pecahan dengan desimal', () => {
  const { done } = returnAll({ quantity: '0.3', total: '1000', service: '0', tax: '99' }, [
    '0.1',
    '0.2',
  ]);
  expect(done).toMatchObject({ amount: '1000', tax: '99' });
});

it('menutup sisa retur lama tanpa melebihi total baris', () => {
  // Aturan lama mengembalikan pajak 3 + 3 dari 10; sisa 4 keluar di retur terakhir.
  const line = { quantity: '3', total: '110', service: '0', tax: '10' };
  const old = { quantity: '2', amount: '74', service: '0', tax: '6' };
  expect(refundPart(line, old, '1')).toEqual({ amount: '36', service: '0', tax: '4' });
  // Bila pajak lama terlanjur berlebih, nominal tetap berhenti di total baris.
  const over = { quantity: '2', amount: '74', service: '0', tax: '12' };
  expect(refundPart(line, over, '1')).toEqual({ amount: '36', service: '0', tax: '0' });
});

it('baris gratis dapat diretur dengan nominal nol', () => {
  const line = { quantity: '1', total: '0', service: '0', tax: '0' };
  expect(refundPart(line, none, '1')).toEqual({ amount: '0', service: '0', tax: '0' });
});
