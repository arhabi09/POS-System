import { AuthorizationError, DomainError } from '@pos/backend-shared-kernel';
import type { PaymentActor } from './commands.js';

export function permitted(ok: boolean) {
  if (!ok)
    throw new AuthorizationError('PAYMENT_FORBIDDEN', 'Tidak berwenang melakukan tindakan ini');
}
export function requireFunds(ok: unknown, msg = 'Saldo tidak mencukupi'): asserts ok {
  if (!ok) throw new DomainError('PAYMENT_INVALID', msg);
}
export function units(value: string) {
  const [whole = '0', fraction = ''] = value.split('.');
  return BigInt(whole + fraction.padEnd(4, '0'));
}
export function remaining(total: string, used: string) {
  const delta = units(total) - units(used);
  requireFunds(delta > 0n);
  return String(delta / 10000n) + '.' + String(delta % 10000n).padStart(4, '0');
}
export function canVerify(
  actor: PaymentActor,
  mode: string,
  terminal: string | null,
  shift: string | null,
) {
  if (mode === 'verifier') return actor.owner || actor.verifier;
  return actor.cashier && !!actor.shift && actor.shift === shift && actor.terminal === terminal;
}
