import { DomainError } from '@pos/backend-shared-kernel';

export type CashPolicy = {
  categories: string[];
  perTransaction: string;
  daily: string;
  approvalFrom: string;
  proofRequired: boolean;
  drawerLimit: string;
};
export type CashRequest = { id: string; shift: string; amount: string; reason: string } & (
  | { kind: 'deposit' }
  | { kind: 'expense'; category: string; recipient: string; proof?: string | undefined }
);

export function scaled(value: string) {
  const [whole = '0', part = ''] = value.split('.');
  return BigInt(whole + part.padEnd(4, '0'));
}
export function approvalRequired(request: CashRequest, policy: CashPolicy | null, spent: string) {
  if (request.kind === 'deposit') return true;
  if (!policy) throw new DomainError('CASH_POLICY', 'Atur batas kas kecil terlebih dahulu.');
  if (!policy.categories.includes(request.category))
    throw new DomainError('CASH_CATEGORY', 'Kategori tidak diizinkan.');
  if (policy.proofRequired && !request.proof)
    throw new DomainError('CASH_PROOF', 'Lampirkan nota pengeluaran.');
  const amount = scaled(request.amount);
  if (amount > scaled(policy.perTransaction) || amount + scaled(spent) > scaled(policy.daily))
    throw new DomainError('CASH_LIMIT', 'Batas pengeluaran terlampaui.');
  return amount >= scaled(policy.approvalFrom);
}
