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
export const businessTypes = ['retail', 'fnb', 'hybrid'] as const;
export type BusinessType = (typeof businessTypes)[number];
/** Menu, meja dan dapur hanya untuk usaha F&B atau campuran (SaaS-01). */
export const sellsFood = (type: string) => type !== 'retail';
export const workspaceSchema = z.strictObject({
  requestId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  outlet: z.string().trim().min(1).max(120),
  businessType: z.enum(businessTypes),
  plan: z.enum(['Starter', 'Business', 'Enterprise']),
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
  }),
);
export type AccountContext = z.infer<typeof contextSchema>;
export type Session = z.infer<typeof sessionSchema>;
export type Team = z.infer<typeof teamSchema>;
