import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { approvalRequired } from './domain/policy.js';
import { summarize, exportCashDay } from './index.js';
import { reportRows } from './infrastructure/export.js';

const input = {
  kind: 'expense' as const,
  id: 'a',
  shift: 'b',
  reason: 'kertas',
  category: 'ATK',
  recipient: 'Toko',
  amount: '50000',
  proof: 'nota',
};
const policy = {
  categories: ['ATK'],
  perTransaction: '75000',
  daily: '100000',
  approvalFrom: '50000',
  proofRequired: true,
  drawerLimit: '1000000',
};
it('menerapkan batas dan ambang persetujuan sampai pecahan terakhir', () => {
  expect(approvalRequired(input, policy, '50000')).toBe(true);
  expect(approvalRequired({ ...input, amount: '49999' }, policy, '0')).toBe(false);
  expect(() => approvalRequired(input, policy, '50000.0001')).toThrow('Batas');
  expect(() => approvalRequired({ ...input, amount: '75001' }, policy, '0')).toThrow('Batas');
  expect(() => approvalRequired({ ...input, proof: '' }, policy, '0')).toThrow('nota');
  expect(() => approvalRequired({ ...input, category: 'lain' }, policy, '0')).toThrow('Kategori');
});
it('setoran selalu memerlukan penerima tanpa memakan kuota biaya', () => {
  expect(approvalRequired({ ...input, kind: 'deposit', amount: '2500000' }, policy, '100000')).toBe(
    true,
  );
});
it('menandai antrean dan memakai rekap tetap untuk kedua format', async () => {
  const totals = {
    expense: '50000',
    deposit: '2500000',
    safe: '12500000',
    expected: '1000000',
    digital: '0',
    pending: '0',
    unmatched: '0',
  };
  const day = summarize('outlet', '2026-12-21', [], totals, [
    { device: '1', pending: 1, failed: 0, stale: false, lastSync: '2026-12-21' },
  ]);
  expect(day.provisional).toBe(true);
  expect(day.unsynced).toEqual(['1']);
  expect(reportRows(day)).toContainEqual(['Saldo brankas', '12500000']);
  expect((await PDFDocument.load(await exportCashDay(day, 'pdf'))).getPageCount()).toBe(1);
  expect((await exportCashDay(day, 'xlsx')).subarray(0, 2).toString()).toBe('PK');
});
