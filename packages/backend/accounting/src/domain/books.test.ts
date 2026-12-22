import { it, expect } from 'vitest';
import { summarize, pair, n, depreciation } from './books.js';

it('membagi residu penyusutan sampai digit terakhir', () => {
  expect(
    [0, 1, 2].reduce((total, i) => total + n(depreciation('100.0001', '1.0002', 3, i)), 0n),
  ).toBe(989999n);
});
it('menolak selisih kecil sekalipun', () => {
  expect(() =>
    pair([
      { code: '1101', side: 'debit', amount: '1' },
      { code: '3101', side: 'credit', amount: '1.0001' },
    ]),
  ).toThrow();
});
it('mengosongkan perantara QRIS dan mengecualikan transfer internal dari arus kas', () => {
  const date = '2026-01-01';
  const accounts = ['1101', '1102', '1130', '4101', '6101'].map((code) => ({
    code,
    name: code,
    cash: ['1101', '1102'].includes(code),
    active: true,
    heading: false,
  }));
  const row = (debit: string, credit: string, amount: string) => ({
    date,
    debit,
    credit,
    amount,
    kind: 'payment',
    source: 'p',
    reference: 'p',
    version: 1,
    order_id: null,
  });
  const report = summarize(
    accounts,
    [
      row('1130', '4101', '100000'),
      row('1102', '1130', '99300'),
      row('6101', '1130', '700'),
      row('1101', '1102', '20000'),
    ],
    date,
    date,
  );
  expect(report.totals.find((x) => x.code === '1130')?.balance).toBe('0');
  expect(report).toMatchObject({
    cash: '99300',
    operating: '99300',
    profit: '99300',
    difference: '0',
  });
});
