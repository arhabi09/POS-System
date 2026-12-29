import { expect, it } from 'vitest';
import type { PurchaseQuote } from '@pos/contracts';
import {
  addUnit,
  blocked,
  draftProblem,
  emptyDraft,
  emptyLine,
  findUnit,
  purchaseBody,
  quantity,
  rupiah,
  validDate,
  type ReceivingDraft,
} from './receiving';

const today = '2026-12-29';
const pcs = {
  variant: 'v1',
  sku: 'S1',
  name: 'Susu',
  base: 'PCS',
  unit: 'u1',
  code: 'PCS',
  factor: '1',
  barcodes: ['0001'],
};
const box = { ...pcs, unit: 'u2', code: 'DUS', factor: '12', barcodes: ['0002'] };
const draft = (extra: Partial<ReceivingDraft> = {}): ReceivingDraft => ({
  ...emptyDraft('id'),
  supplier: 's',
  number: ' INV-1 ',
  lines: [{ ...emptyLine('a', box), quantity: '2,5', price: '60000' }],
  ...extra,
});
const withLine = (extra: object, more: Partial<ReceivingDraft> = {}) => {
  const d = draft(more);
  return { ...d, lines: d.lines.map((l) => ({ ...l, ...extra })) };
};

it('memilih satuan dari barcode dan menambah jumlah saat dipindai ulang', () => {
  expect(findUnit([pcs, box], ' 0002 ')).toBe(box);
  expect(findUnit([pcs, box], '9')).toBeUndefined();
  const first = addUnit([], box, 'a');
  expect(first.added).toBe(true);
  const again = addUnit(first.lines, box, 'b');
  expect(again).toMatchObject({ added: false, key: 'a' });
  expect(again.lines[0]?.quantity).toBe('2');
  expect(addUnit(again.lines, pcs, 'c').lines).toHaveLength(2);
});

it('membaca jumlah, rupiah dan tanggal', () => {
  expect(quantity('01,5')).toBe('1.5');
  expect(quantity('')).toBe('0');
  expect(quantity('-1')).toBeUndefined();
  expect(rupiah('Rp12.000')).toBe('12000');
  expect(rupiah('000')).toBe('0');
  expect(validDate('2026-02-30')).toBe(false);
  expect(validDate('2026-12-30', today)).toBe(false);
  expect(validDate(today, today)).toBe(true);
});

it('menemukan isian yang belum benar', () => {
  expect(draftProblem(draft(), today)).toBeUndefined();
  expect(draftProblem(draft({ supplier: '' }), today)).toBe('supplier');
  expect(draftProblem(draft({ number: ' ' }), today)).toBe('number');
  expect(draftProblem(draft({ received: '2027-01-01' }), today)).toBe('date');
  expect(draftProblem(draft({ due: 'besok' }), today)).toBe('due');
  expect(draftProblem(draft({ lines: [] }), today)).toBe('lines');
  expect(draftProblem(withLine({ quantity: '0' }), today)).toBe('quantity');
  expect(draftProblem(withLine({ quantity: '0', bonus: '1' }), today)).toBeUndefined();
  expect(draftProblem(withLine({ price: '' }), today)).toBe('price');
  expect(draftProblem(withLine({ received: '3' }), today)).toBe('received');
  expect(draftProblem(withLine({ received: '1', damaged: '2' }), today)).toBe('condition');
  expect(draftProblem(withLine({ discount: { kind: 'percent', value: '101' } }), today)).toBe(
    'discount',
  );
  expect(draftProblem(draft({ discount: { kind: 'percent', value: '101' } }), today)).toBe(
    'discount',
  );
  expect(draftProblem(draft({ basis: 'weight' }), today)).toBe('weight');
  expect(draftProblem(draft({ basis: 'manual', freight: '100' }), today)).toBe('manual');
  expect(
    draftProblem(withLine({ manual: '100' }, { basis: 'manual', freight: '100' }), today),
  ).toBeUndefined();
});

it('menyusun perintah yang sama dengan dashboard', () => {
  const direct = purchaseBody(
    withLine(
      { received: '2', link: 'x' },
      { pay: 'cash', due: '2027-01-01', received: today, delivery: ' SJ ' },
    ),
    today,
    'ack',
  );
  expect(direct).toMatchObject({
    type: 'direct',
    number: 'INV-1',
    delivery: 'SJ',
    pay: 'cash',
    ack: 'ack',
    lines: [{ quantity: '2.5', received: '2', price: '60000', bonus: '0' }],
  });
  expect(direct).not.toHaveProperty('due');
  expect(direct).not.toHaveProperty('received');
  expect(direct.lines[0]).not.toHaveProperty('link');
  const late = purchaseBody(
    withLine(
      { received: '2', link: 'x' },
      { type: 'receipt', pay: 'cash', received: '2026-12-28', invoiceFile: 'f', deliveryFile: 'g' },
    ),
    today,
  );
  expect(late).toMatchObject({ received: '2026-12-28', deliveryFile: 'g', lines: [{ link: 'x' }] });
  for (const key of ['pay', 'invoiceFile', 'ack']) expect(late).not.toHaveProperty(key);
  expect(late.lines[0]).not.toHaveProperty('received');
});

it('menahan kenaikan harga dan nominal yang perlu persetujuan', () => {
  const quote: PurchaseQuote = {
    total: '1',
    approval: true,
    ack: 'a',
    lines: [],
    comparison: [{ variant: 'v1', previous: '1', effective: '2', warning: true }],
  };
  expect(blocked(quote, false, true)).toBe('price');
  expect(blocked(quote, true, false)).toBe('approval');
  expect(blocked(quote, true, true)).toBeUndefined();
});
