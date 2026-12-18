import { expect, it } from 'vitest';
import { LAST_CASHIER, lockKey, readLock, readRemembered, remaining } from './memory';

const store = (data: Record<string, string>) => ({ getItemSync: (k: string) => data[k] ?? null });

it('membaca kasir terakhir dan mengabaikan data rusak', () => {
  expect(readRemembered(store({ [LAST_CASHIER]: '{"code":"K1","name":"Dina"}' }))).toEqual({
    code: 'K1',
    name: 'Dina',
  });
  expect(readRemembered(store({ [LAST_CASHIER]: '{oops' }))).toBeUndefined();
  expect(readRemembered(store({ [LAST_CASHIER]: '{"code":1}' }))).toBeUndefined();
});

it('kunci PIN berlaku sampai batas waktunya dan menampilkan hitung mundur', () => {
  const s = store({ [lockKey('K1')]: '2000' });
  expect(readLock(s, 'K1', 1000)).toBe(2000);
  expect(readLock(s, 'K1', 2000)).toBeUndefined();
  expect(readLock(s, undefined, 0)).toBeUndefined();
  expect(remaining(15 * 60_000, 28_000)).toBe('14:32');
  expect(remaining(0, 5)).toBe('00:00');
});
