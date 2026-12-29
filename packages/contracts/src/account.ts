import { plans } from './billing';
import { z } from 'zod';
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(12).max(128),
});
export const registerSchema = loginSchema.extend({
  name: z.string().trim().min(1).max(150),
  otp: z.string().regex(/^\d{6}$/),
});
/** Pola yang paling cepat ditebak: angka berulang atau berurutan, misalnya 111111 dan 123456. */
export function weakPin(pin: string) {
  const steps = new Set(
    Array.from(pin.slice(1), (digit, i) => (Number(digit) - Number(pin[i]) + 10) % 10),
  );
  return /^(\d{1,3})\1+$/.test(pin) || (steps.size === 1 && (steps.has(1) || steps.has(9)));
}
const newPassword = loginSchema.shape.password;
const digits = z.string().regex(/^\d{6}$/);
export const forgotPasswordSchema = z.strictObject({ email: emailSchema });
export const resetPasswordSchema = z.strictObject({
  email: emailSchema,
  otp: digits,
  password: newPassword,
});
export const changePasswordSchema = z.strictObject({
  current: z.string().min(1).max(128),
  password: newPassword,
});
/** Bukti langkah kedua: kode autentikator atau satu kode pemulihan. */
const secondFactor = { code: digits.optional(), recovery: z.string().trim().max(20).optional() };
const oneFactor = (v: { code?: string | undefined; recovery?: string | undefined }) =>
  Boolean(v.code) !== Boolean(v.recovery);
export const mfaVerifySchema = z
  .strictObject({
    ticket: z.string().length(43),
    trust: z.boolean().default(false),
    ...secondFactor,
  })
  .refine(oneFactor);
export const mfaDisableSchema = z
  .strictObject({ password: z.string().min(1).max(128), ...secondFactor })
  .refine(oneFactor);
/** Jawaban login saat verifikasi dua langkah aktif: belum ada sesi, hanya tiket lima menit. */
export const mfaChallengeSchema = z.object({ mfa: z.literal(true), ticket: z.string() });
export const accountSecuritySchema = z.object({ mfa: z.boolean(), recovery: z.number() });
export const mfaSetupSchema = z.object({ secret: z.string(), uri: z.string() });
export const recoveryCodesSchema = z.object({ codes: z.array(z.string()) });
export const businessTypes = ['retail', 'fnb', 'hybrid'] as const;
export type BusinessType = (typeof businessTypes)[number];
/** Menu, meja dan dapur hanya untuk usaha F&B atau campuran (SaaS-01). */
export const sellsFood = (type: string) => type !== 'retail';
export const workspaceSchema = z.strictObject({
  requestId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  outlet: z.string().trim().min(1).max(120),
  businessType: z.enum(businessTypes),
  plan: z.enum(plans),
});
export const businessProfileSchema = z.strictObject({
  name: workspaceSchema.shape.name,
  businessType: z.enum(businessTypes).optional(),
});
export const contextSchema = z.object({
  profile: z.object({ email: z.string(), full_name: z.string() }),
  workspaces: z.array(z.object({ id: z.string(), name: z.string() })),
  active: z
    .object({
      id: z.string(),
      name: z.string(),
      plan: z.string(),
      billingNotice: z.string().optional(),
      outletCapacity: z.number().nullable().optional(),
      business_type: z.string(),
      is_owner: z.boolean(),
      is_primary_owner: z.boolean(),
      mid: z.string(),
      roles: z.array(z.string()),
      outlets: z.array(z.string()),
      permissions: z.array(z.string()),
      outletNames: z.array(z.string()),
    })
    .nullable(),
});
export const sessionSchema = contextSchema.extend({ accessToken: z.string() });
export const teamSchema = z.array(
  z.object({
    id: z.string(),
    display_name: z.string(),
    /** Null untuk kasir lokal atau akun yang dinonaktifkan. */
    email: z.string().nullable(),
    /** Kasir lokal tanpa akun global. */
    local: z.boolean(),
    status: z.string(),
    is_owner: z.boolean(),
    roles: z.array(z.string()),
    allowed: z.array(z.string()),
    denied: z.array(z.string()),
    outlets: z.array(z.string()),
    /** Null bila anggota tidak punya PIN kasir. */
    pin: z
      .object({
        code: z.string(),
        changed: z.string().nullable(),
        failures: z.number(),
        locked: z.boolean(),
      })
      .nullable(),
  }),
);
export type AccountContext = z.infer<typeof contextSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Team = z.infer<typeof teamSchema>;
