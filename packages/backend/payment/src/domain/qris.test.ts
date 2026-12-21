import { describe, expect, it } from 'vitest';
import {
  cancelQris,
  decideQris,
  qrisIssuanceAllowed,
  reportQris,
  restoreQris,
  type QrisRequest,
} from './qris.js';

const qr: QrisRequest = {
  id: 'q',
  verification: 'verifier',
  terminal: 'A',
  shift: 's',
  amount: '100000',
  methodVersion: 'v1',
  status: 'active',
  issuedAt: 100,
  expiresAt: 200,
};
const report = {
  id: 'r',
  evidence: 'e',
  reference: 'bank1',
  paidAt: 150,
  amount: '100000.0000',
  validAtIssue: true,
  destinationVerified: true,
};
const owner = {
  id: 'p',
  outlet: 'o',
  businessDate: '2026-12-21',
  owner: true,
  verifier: false,
  cashier: true,
  pinVerified: false,
  specialApproval: false,
};
const refs = new Set<string>();
describe('QRIS merchant', () => {
  it('blokir penerbitan dan pulihkan batas waktu asli', () => {
    expect(qrisIssuanceAllowed('ID.TEST.WWW', [])).toBe(false);
    expect(qrisIssuanceAllowed('ID.TEST.WWW', ['ID.TEST.WWW'])).toBe(true);
    expect(restoreQris(qr, 199)).toEqual(qr);
    expect(restoreQris(qr, 200).status).toBe('expired');
    expect(() => restoreQris(qr, 99)).toThrow();
  });
  it('waktu bayar menentukan keterlambatan meskipun sinkronisasi terlambat', () => {
    const result = reportQris(restoreQris(qr, 200), report, 300, '150000', refs);
    expect(result.route).toBe('pending');
    expect(restoreQris(result.qr, 400).status).toBe('reported');
    expect(() => cancelQris(result.qr, 400)).toThrow();
    expect(() =>
      decideQris({ ...owner, owner: false }, result, { accept: true }, '150000', refs),
    ).toThrow();
    expect(() => decideQris(owner, result, { accept: true }, '99999', refs)).toThrow();
    expect(() => decideQris(owner, result, { accept: false }, '150000', refs)).toThrow();
    const closed = decideQris(owner, result, { accept: true }, '150000', refs);
    expect(closed.status).toBe('closed');
    expect(reportQris(closed, report, 400, '0', new Set(['BANK1'])).route).toBe('duplicate');
    expect(
      reportQris(closed, { ...report, id: '2', reference: 'BANK2' }, 400, '0', refs).route,
    ).toBe('review');
  });
  it.each([
    { paidAt: 200 },
    { amount: '99999' },
    { validAtIssue: false },
    { reference: '' },
    { destinationVerified: false },
  ])('tinjau laporan meragukan %o', (change) => {
    const result = reportQris(qr, { ...report, ...change }, 300, '100000', refs);
    expect(result.route).toBe('review');
    expect(() => decideQris(owner, result, { accept: true }, '100000', refs)).toThrow();
  });
  it('tinjau setelah pembatalan dan saat sisa tagihan berubah', () => {
    expect(reportQris(cancelQris(qr, 120), report, 180, '150000', refs).route).toBe('review');
    expect(reportQris(qr, report, 180, '10000', refs).route).toBe('review');
  });
});
