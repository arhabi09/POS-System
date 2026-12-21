import { expect, it } from 'vitest';
import { buildQris, parseStaticQris } from './qris';

// Data fiktif, CRC referensi dihitung secara terpisah dengan binascii.crc_hqx.
const sample =
  '00020101021126580011ID.TEST.WWW011993600000000000000000209TEST123450303UMI51440014ID.CO.QRIS.WWW0215ID00000000000000303UMI5204581253033605802ID5910WARUNG UJI6007JAKARTA61051234562100706TERM016304BFE8';
const dynamic =
  '00020101021226580011ID.TEST.WWW011993600000000000000000209TEST123450303UMI51440014ID.CO.QRIS.WWW0215ID00000000000000303UMI52045812530336054061000005802ID5910WARUNG UJI6007JAKARTA61051234562100706TERM01630439A1';
it('membaca identitas dan mempertahankan rute serta terminal saat mengisi nominal', () => {
  expect(parseStaticQris(sample)).toEqual({
    name: 'WARUNG UJI',
    city: 'JAKARTA',
    provider: 'ID.TEST.WWW',
    nmid: 'ID0000000000000',
  });
  expect(buildQris(sample, '100000')).toBe(dynamic);
  expect(() => parseStaticQris(dynamic)).toThrow('QR ini sudah dinamis');
  expect(() => buildQris(dynamic, '1')).toThrow('QR ini sudah dinamis');
});
it.each(['0', '01', '-1', '1.1', '1e2', '10000000000000'])('menolak nominal %s', (amount) => {
  expect(() => buildQris(sample, amount)).toThrow('Nominal QRIS tidak valid');
});
it.each([
  '',
  sample.slice(0, -1),
  sample.replace('WARUNG', 'WARANG'),
  sample + '000201',
  sample.replace('2658', '2699'),
])('menolak payload rusak', (input) => {
  expect(() => parseStaticQris(input)).toThrow('Bukan QRIS valid');
});

it.each([
  ['5303360', '5303840', 'DE45'],
  ['ID0000000000000', 'XX0000000000000', '07C4'],
  ['6304', '53033606304', '8A4E'],
  ['0011ID.TEST', '0099ID.TEST', '39A4'],
  ['5802ID', '5502025802ID', '06AE'],
  ['010211', '010299', '4D25'],
  ['5802ID', '5802SG', 'E3C7'],
  ['ID.CO.QRIS.WWW', 'ID.CO.FAKE.WWW', 'EFE6'],
])('menolak field %s yang diubah menjadi %s meskipun CRC benar', (from, to, crc) => {
  const input = sample.slice(0, -4).replace(from, to) + crc;
  expect(() => parseStaticQris(input)).toThrow('Bukan QRIS valid');
});

// Identitas simulasi, bukan spesimen resmi merchant.
it('menjaga rute GoPay dan NMID fiktif pada QR bernominal', () => {
  const qr =
    '00020101021126620015ID.CO.GOPAY.WWW011993600000000000000000209TEST123450303UMI51440014ID.CO.QRIS.WWW0215ID00000000000000303UMI5204581253033605802ID5910WARUNG UJI6007JAKARTA61051234562100706TERM016304674F';
  expect(parseStaticQris(qr).provider).toBe('ID.CO.GOPAY.WWW');
  const result = buildQris(qr, '25000');
  expect(result.slice(12, result.indexOf('5303360'))).toBe(qr.slice(12, qr.indexOf('5303360')));
  expect(result).toContain('5303360540525000');
});
