import { z } from 'zod';
export const auditCommand = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('list'),
    outlet: z.uuid().optional(),
    q: z.string().trim().max(100).optional(),
    day: z.iso.date().optional(),
    action: z.enum(['Harga', 'Refund', 'Anonimisasi', 'Ekspor']).optional(),
    minimum: z
      .string()
      .regex(/^\d{1,19}$/)
      .optional(),
    alert: z.uuid().optional(),
    offset: z.int().nonnegative().optional(),
  }),
  z.strictObject({
    type: z.literal('rule'),
    threshold: z.int().min(1).max(10000),
    enabled: z.boolean(),
  }),
  z.strictObject({
    type: z.literal('review'),
    id: z.uuid(),
    decision: z.enum(['wajar', 'tindak lanjut']),
    note: z
      .string()
      .trim()
      .min(1)
      .max(250)
      .regex(/^(?![\s\S]*\b(pin|password|token|bearer|otp)\b)/i),
  }),
]);
export type AuditCommand = z.infer<typeof auditCommand>;
export type AuditEntry = {
  id: string;
  at: string;
  actor: string;
  device: string;
  action: string;
  detail: string;
  reason: string;
  amount: string | null;
  approver: string | null;
  source: string;
  prior: unknown;
  current_value: unknown;
};
export type AuditResult = {
  entries: AuditEntry[];
  alerts: {
    id: string;
    at: string;
    actor: string;
    threshold: number;
    shift: string;
    decision: string | null;
    note: string | null;
  }[];
  rule: { enabled: boolean; threshold: number };
};
