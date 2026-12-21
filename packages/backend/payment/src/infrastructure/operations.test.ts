import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import { expect, it, vi } from 'vitest';
import { paymentCommandSchema, type PaymentHooks } from '../domain/commands.js';
import { runPayment } from './operations.js';

const actor = {
  id: randomUUID(),
  outlet: randomUUID(),
  businessDate: '2026-12-21',
  owner: true,
  verifier: false,
  cashier: true,
  pinVerified: true,
  specialApproval: false,
};
const tid = randomUUID();
const id = randomUUID();
const payment = randomUUID();
const evidence = randomUUID();
const hooks = {
  protectQris: vi.fn(),
  journal: vi.fn(),
  reverse: vi.fn(),
  allocate: vi.fn(),
  checkCustomer: vi.fn(),
  lockOrder: vi.fn(),
} satisfies PaymentHooks;
const receipt = {
  method: 'edc',
  amount: '100000',
  refunded: '0',
  excess: '0',
  unsettled: '100000',
  account: 'bank',
};
function fakeDb(data: object, prior?: object) {
  const query = vi.fn((sql: string) =>
    Promise.resolve(
      sql.includes('SELECT command')
        ? prior
          ? [prior]
          : []
        : sql.startsWith('SELECT')
          ? [data]
          : [],
    ),
  );
  return { query, queryRunner: { isTransactionActive: true } } as unknown as EntityManager;
}
it('menolak nominal dengan pembulatan atau atribut izin tambahan', () => {
  const command = { type: 'redeem', id, customer: randomUUID(), order: randomUUID() };
  for (const amount of ['0', '-1', '1.5', '0.00001', '1e3'])
    expect(paymentCommandSchema.safeParse({ ...command, amount }).success).toBe(false);
  expect(paymentCommandSchema.safeParse({ ...command, amount: '100', owner: true }).success).toBe(
    false,
  );
});
it('mengembalikan hasil replay, menolak ID sama dengan isi berbeda', async () => {
  const command = { type: 'decide' as const, id, report: randomUUID(), accept: true };
  await expect(
    runPayment(fakeDb({}, { same: true, result: 'confirmed' }), tid, actor, command, hooks),
  ).resolves.toEqual({ id, status: 'confirmed' });
  await expect(runPayment(fakeDb({}, { same: false }), tid, actor, command, hooks)).rejects.toThrow(
    'ID pembayaran',
  );
});
it('memisahkan bank dan biaya pada pencairan parsial', async () => {
  const command = {
    type: 'settle' as const,
    id,
    payment,
    evidence,
    bank: 'bank',
    gross: '60000',
    fee: '420',
    date: actor.businessDate,
    reference: 'r',
  };
  await runPayment(fakeDb(receipt), tid, actor, command, hooks);
  expect(hooks.journal).toHaveBeenCalledWith(id, command.date, 'settle', [
    { debit: '1102', credit: '1130', amount: '59580.0000' },
    { debit: '6101', credit: '1130', amount: '420' },
  ]);
  await expect(
    runPayment(fakeDb({ ...receipt, unsettled: '40000' }), tid, actor, command, hooks),
  ).rejects.toThrow();
});
it('membatasi refund sesuai pencairan, refund lama dan persetujuan', async () => {
  const command = {
    type: 'refund' as const,
    id,
    payment,
    evidence,
    amount: '10000',
    reason: 'koreksi',
  };
  const db = fakeDb({ ...receipt, unsettled: '0', refunded: '90000' });
  await expect(
    runPayment(db, tid, actor, { ...command, account: 'other' }, hooks),
  ).rejects.toThrow();
  await expect(
    runPayment(db, tid, { ...actor, pinVerified: false }, command, hooks),
  ).rejects.toThrow();
  await expect(
    runPayment(db, tid, actor, { ...command, amount: '10001' }, hooks),
  ).rejects.toThrow();
  await expect(runPayment(fakeDb(receipt), tid, actor, command, hooks)).rejects.toThrow();
  await runPayment(db, tid, actor, command, hooks);
  expect(hooks.reverse).toHaveBeenCalledTimes(1);
  await runPayment(
    db,
    tid,
    { ...actor, specialApproval: true, approverId: randomUUID() },
    { ...command, id: randomUUID(), account: 'other' },
    hooks,
  );
  expect(hooks.reverse).toHaveBeenCalledTimes(2);
});
