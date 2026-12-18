import { expect, it } from 'vitest';
import { amount, initials, money, short } from './format';
import { press } from './keys';

it('memformat rupiah dan bentuk pendek', () => {
  expect(money('2140000')).toBe('Rp2.140.000');
  expect(money(-55000)).toBe('−Rp55.000');
  expect(amount(500000)).toBe('500.000');
  expect(short(500000)).toBe('500rb');
  expect(short(17500)).toBe('17,5rb');
  expect(short(1040000)).toBe('1,04 jt');
  expect(initials('Dina Pratiwi')).toBe('DP');
  expect(initials(' ')).toBe('?');
});

it('keypad menolak nol di depan dan melewati batas', () => {
  expect(press('', '0', 6)).toBe('');
  expect(press('', '000', 9)).toBe('');
  expect(press('5', '000', 9)).toBe('5000');
  expect(press('12345', '6', 6)).toBe('123456');
  expect(press('123456', '7', 6)).toBe('123456');
  expect(press('12', 'del', 6)).toBe('1');
  expect(press('', 'del', 6)).toBe('');
  expect(press('', '0', 6, 'pin')).toBe('0');
  expect(press('0', '7', 6, 'pin')).toBe('07');
});
