import type { PaymentActor } from './commands.js';
import { canVerify, permitted, requireFunds, units } from './rules.js';

/** State of an existing QR on its owning terminal. Production activation follows D-06. */
export interface QrisRequest {
  readonly id: string;
  readonly methodVersion: string;
  readonly terminal: string;
  readonly shift: string;
  readonly verification: 'cashier' | 'verifier';
  readonly issuedAt: number;
  readonly expiresAt: number;
  readonly amount: string;
  readonly status: 'active' | 'reported' | 'expired' | 'cancelled' | 'closed';
  readonly report?: QrisReport;
}
export interface QrisReport {
  readonly id: string;
  readonly evidence: string;
  readonly amount: string;
  readonly reference?: string;
  readonly paidAt?: number;
  readonly destinationVerified: boolean;
  readonly validAtIssue: boolean;
}

export function qrisIssuanceAllowed(provider: string, profiles: readonly string[]): boolean {
  return profiles.some(
    (profile) =>
      profile.trim().length > 0 && profile.trim().toUpperCase() === provider.toUpperCase(),
  );
}

export function restoreQris(qr: QrisRequest, now: number): QrisRequest {
  requireFunds(
    Number.isSafeInteger(now) &&
      Number.isSafeInteger(qr.issuedAt) &&
      Number.isSafeInteger(qr.expiresAt) &&
      qr.expiresAt > qr.issuedAt &&
      now >= qr.issuedAt,
    'Waktu QR tidak dapat diverifikasi',
  );
  requireFunds(
    /^\d{1,15}(\.\d{1,4})?$/.test(qr.amount) && units(qr.amount) > 0n,
    'Nominal QR tidak valid',
  );
  return qr.status === 'active' && now >= qr.expiresAt ? { ...qr, status: 'expired' } : qr;
}

export function cancelQris(qr: QrisRequest, now: number): QrisRequest {
  const current = restoreQris(qr, now);
  requireFunds(current.status === 'active', 'QR tidak dapat dibatalkan');
  return { ...current, status: 'cancelled' };
}

/** Never allocate funds automatically, including when an offline report arrives late. */
export function reportQris(
  qr: QrisRequest,
  report: QrisReport,
  now: number,
  remaining: string,
  verifiedReferences: ReadonlySet<string>,
) {
  const current = restoreQris(qr, now);
  requireFunds(
    report.id &&
      report.evidence &&
      /^\d{1,15}(\.\d{1,4})?$/.test(report.amount) &&
      units(report.amount) > 0n,
    'Laporan QR tidak valid',
  );
  const ref = report.reference?.trim().toUpperCase();
  if (ref && verifiedReferences.has(ref)) return { qr: current, route: 'duplicate' } as const;
  if (
    current.status === 'closed' ||
    current.status === 'cancelled' ||
    current.status === 'reported'
  )
    return { qr: current, route: 'review' } as const;
  const next: QrisRequest = { ...current, status: 'reported', report };
  const t = report.paidAt;
  if (
    !ref ||
    !report.validAtIssue ||
    !report.destinationVerified ||
    t === undefined ||
    !Number.isSafeInteger(t) ||
    t < qr.issuedAt ||
    t > now ||
    t >= qr.expiresAt ||
    units(report.amount) !== units(qr.amount) ||
    units(report.amount) > units(remaining)
  ) {
    return { qr: next, route: 'review' } as const;
  }
  return { qr: next, route: 'pending' } as const;
}

export function decideQris(
  actor: PaymentActor,
  result: ReturnType<typeof reportQris>,
  decision: { accept: boolean; reason?: string },
  remaining: string,
  verifiedReferences: ReadonlySet<string>,
): QrisRequest {
  const { qr, route } = result;
  permitted(canVerify(actor, qr.verification, qr.terminal, qr.shift));
  requireFunds(
    qr.status === 'reported' && route === 'pending' && qr.report,
    'Laporan harus ditinjau',
  );
  if (decision.accept) {
    const ref = qr.report.reference?.trim().toUpperCase();
    requireFunds(
      ref && !verifiedReferences.has(ref) && units(qr.amount) <= units(remaining),
      'Referensi atau sisa tagihan berubah',
    );
  } else requireFunds(decision.reason?.trim(), 'Alasan penolakan wajib diisi');
  return { ...qr, status: 'closed' };
}
