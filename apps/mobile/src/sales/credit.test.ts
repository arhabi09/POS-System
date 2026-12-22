import { it, expect, vi } from 'vitest';
import { customerPhone, filterCustomers, afterDays, validDueDate, creditDecision } from './credit';
import { formatReceipt } from './receipt';
import { sendCustomers } from './customers';
import type { SalesDb } from './db';
import { request } from '../terminal';

vi.mock('./db', () => ({ writeLocal: vi.fn() }));
vi.mock('../terminal', () => ({ request: vi.fn() }));

const customer = {
  id: 'c',
  name: 'Pak Joko',
  phone: '628123456789',
  balance: '460000',
  limit: '500000',
  duplicate: false,
};
const choice = { customer, kind: 'kasbon', dueDate: '2027-01-04' } as const;
it('searches by name and Indonesian phone and allows optional phone', () => {
  expect(customerPhone('')).toBeNull();
  expect(customerPhone('+62 812 3456-789')).toBe(customer.phone);
  expect(() => customerPhone('081')).toThrow();
  expect(filterCustomers([customer], 'joko')).toEqual([customer]);
  expect(filterCustomers([customer], '0812')).toEqual([customer]);
  expect(filterCustomers([customer], 'budi')).toEqual([]);
});
it('preserves unsynced profiles on retry and sends a stable ID without balance or limit', async () => {
  const runAsync = vi.fn();
  const db = {
    getAllAsync: () => Promise.resolve([{ profile: JSON.stringify(customer) }]),
    runAsync,
  } as unknown as SalesDb;
  vi.mocked(request).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'c' });
  await expect(sendCustomers(db, 't', 'd')).rejects.toThrow();
  expect(runAsync).not.toHaveBeenCalled();
  await sendCustomers(db, 't', 'd');
  expect(request).toHaveBeenLastCalledWith(
    'identity/cashier/customers',
    { id: 'c', name: customer.name, phone: customer.phone },
    't',
    'd',
  );
  expect(runAsync).toHaveBeenCalledTimes(1);
});
it('rejects missing, invalid and past due dates and crosses year boundaries', () => {
  const today = '2026-12-21';
  expect(afterDays(today, 14)).toBe(choice.dueDate);
  for (const value of ['', '2026-12-20', '2027-02-29', '2027-13-01'])
    expect(validDueDate(value, today)).toBe(false);
  expect(validDueDate(choice.dueDate, today)).toBe(true);
});
it('requires approval only for online excess and does not transfer approval offline', () => {
  expect(creditDecision(choice, '86000', false)).toEqual({ excess: 46000 });
  expect(creditDecision(choice, '86000', false, 'ok')).toMatchObject({
    customer: 'c',
    approval: 'ok',
    offline: false,
  });
  expect(creditDecision(choice, '40000', false)).toMatchObject({ customer: 'c', offline: false });
  expect(creditDecision(choice, '86000', true, 'ok')).toEqual({
    ...choice,
    customer: 'c',
    offline: true,
  });
  expect(creditDecision({ ...choice, kind: 'tempo' }, '86000', false)).toEqual({
    ...choice,
    customer: 'c',
    kind: 'tempo',
  });
});
it('distinguishes outstanding credit and digital receipts from cash', () => {
  const receipt = {
    business: 'Toko',
    outlet: 'Pusat',
    number: '001',
    time: '12:00',
    lines: [],
    subtotal: '86000',
    service: '0',
    tax: '0',
    discount: '0',
    total: '86000',
    tendered: '0',
    change: '0',
  };
  const text = formatReceipt({ ...receipt, credit: { ...choice, customer: customer.name } });
  expect(text).toContain('BELUM LUNAS · jatuh tempo 4 Jan 2027');
  expect(text).not.toContain('Tunai');
  expect(formatReceipt({ ...receipt, credit: { kind: 'digital' } })).toContain(
    'Menunggu verifikasi',
  );
});
