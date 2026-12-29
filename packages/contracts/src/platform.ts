import { z } from 'zod';
import { emailSchema } from './account';

/** Kontrak konsol pemantauan platform (OPS-01 sampai OPS-07). Tidak memuat isi transaksi toko. */
export const platformLogin = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(128),
});
export const platformVerify = z.strictObject({
  ticket: z.string().min(1).max(128),
  code: z.string().regex(/^\d{6}$/),
});
export const platformTicket = z.object({
  ticket: z.string(),
  /** Hanya ada saat autentikator belum terpasang. */
  enroll: z.object({ secret: z.string(), uri: z.string() }).nullable(),
});
export const platformAdmin = z.object({ name: z.string(), email: z.string() });

export const shopStates = [
  'trialing',
  'active',
  'cancelled',
  'past_due',
  'suspended',
  'expired',
] as const;
const state = z.enum(shopStates);
const usage = z.object({ used: z.number(), limit: z.number().nullable() });
export const platformShop = z.object({
  id: z.uuid(),
  name: z.string(),
  businessType: z.string(),
  createdAt: z.string(),
  plan: z.string(),
  state,
  deadline: z.string(),
  usage: z.object({ outlets: usage, staff: usage, devices: usage, products: usage }),
  lastActive: z.string().nullable(),
  pending: z.number(),
  failed: z.number(),
  conflicts: z.number(),
  invoiceSince: z.string().nullable(),
});
export const platformDevice = z.object({
  id: z.uuid(),
  shop: z.uuid(),
  shopName: z.string(),
  outlet: z.string(),
  register: z.string(),
  registeredAt: z.string(),
  appVersion: z.string().nullable(),
  pending: z.number(),
  failed: z.number(),
  conflicts: z.number(),
  lastSync: z.string().nullable(),
  reportedAt: z.string().nullable(),
  clockSkew: z.boolean(),
  health: z.enum(['online', 'offline', 'late', 'never']),
});
export const platformShops = z.object({
  items: z.array(platformShop),
  total: z.number(),
  page: z.number(),
  pages: z.number(),
});
export const platformShopDetail = z.object({
  canManageFree: z.boolean(),
  shop: platformShop,
  owner: z.object({ name: z.string().nullable(), email: z.string().nullable() }),
  devices: z.array(platformDevice),
});
export const platformDevices = z.object({
  items: z.array(platformDevice),
  total: z.number(),
  page: z.number(),
  pages: z.number(),
  counts: z.record(platformDevice.shape.health, z.number()),
});
const service = z.object({
  name: z.enum(['api', 'postgres', 'redis', 'worker']),
  up: z.boolean(),
  detail: z.string().nullable(),
});
const share = z.object({ used: z.number(), total: z.number() });
export const platformServer = z.object({
  at: z.string(),
  services: z.array(service),
  version: z.string(),
  startedAt: z.string(),
  memory: share,
  disk: share.nullable(),
  /** Beban rata-rata satu menit dibanding jumlah inti. */
  load: share,
  databaseBytes: z.number(),
  jobs: z.array(
    z.object({
      queue: z.string(),
      waiting: z.number(),
      failed: z.number(),
      lastFailed: z.string().nullable(),
    }),
  ),
  errors: z.array(
    z.object({
      method: z.string(),
      route: z.string(),
      kind: z.string(),
      count: z.number(),
      lastAt: z.string(),
      lastRequest: z.string(),
    }),
  ),
});
export const attentionKinds = [
  'service_down',
  'disk',
  'memory',
  'errors',
  'jobs',
  'devices_late',
  'sync_failed',
  'conflicts',
  'past_due',
  'suspended',
  'trial_ending',
] as const;
export const platformOverview = z.object({
  at: z.string(),
  shops: z.object({ total: z.number(), recent: z.number(), states: z.record(state, z.number()) }),
  devices: z.object({
    total: z.number(),
    pending: z.number(),
    failed: z.number(),
    health: z.record(platformDevice.shape.health, z.number()),
  }),
  services: z.array(service),
  attention: z.array(
    z.object({
      kind: z.enum(attentionKinds),
      level: z.enum(['danger', 'warning']),
      count: z.number(),
      subject: z.string().nullable(),
    }),
  ),
});
export type PlatformAdmin = z.infer<typeof platformAdmin>;
export type PlatformTicket = z.infer<typeof platformTicket>;
export type PlatformShop = z.infer<typeof platformShop>;
export type PlatformDevice = z.infer<typeof platformDevice>;
export type PlatformServer = z.infer<typeof platformServer>;
export type PlatformOverview = z.infer<typeof platformOverview>;
