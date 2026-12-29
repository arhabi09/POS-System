import type { EntityManager } from 'typeorm';
import type {
  Checkout,
  PlatformDevice,
  PlatformServer,
  PlatformShop,
  Pricing,
} from '@pos/contracts';
import { limits, status } from '@pos/backend-subscription';
import { deviceHealth } from '../domain/health.js';

type ShopRow = {
  id: string;
  name: string;
  business_type: string;
  created_at: Date;
  owner_name: string | null;
  owner_email: string | null;
  plan: Checkout['plan'];
  subscription_status: string;
  deadline: Date;
  packs: Checkout['addons'];
  outlets: number;
  staff: number;
  devices: number;
  products: number;
  last_active: Date | null;
  pending: number;
  failed: number;
  conflicts: number;
  invoice_due: Date | null;
};
type DeviceRow = {
  id: string;
  shop: string;
  shop_name: string;
  outlet: string;
  register: string;
  registered_at: Date;
  app_version: string | null;
  pending: number;
  failed: number;
  last_sync: Date | null;
  reported_at: Date | null;
  clock_skew: boolean;
  conflicts: number;
};
const iso = (at: Date | null) => at?.toISOString() ?? null;

export type Contact = { name: string | null; email: string | null };
/** Metadata usaha. Kontak pemilik hanya terisi bila satu usaha diminta. */
export async function shops(db: EntityManager, token: string, only: string | null, now: number) {
  const [price] = await db.query<{ body: Pricing }[]>('SELECT body FROM subscription.prices');
  if (!price) throw new Error('Harga paket belum tersedia.');
  const rows = await db.query<ShopRow[]>('SELECT * FROM platform.shops($1,$2)', [token, only]);
  return rows.map((row): { shop: PlatformShop; owner: Contact } => {
    const free = row.subscription_status === 'free';
    const max = free
      ? price.body.limits.Lite
      : limits({ plan: row.plan, months: 1, addons: row.packs }, price.body);
    const usage = (key: keyof Checkout['addons']) => ({ used: row[key], limit: max[key] });
    return {
      owner: { name: row.owner_name, email: row.owner_email },
      shop: {
        id: row.id,
        name: row.name,
        businessType: row.business_type,
        createdAt: row.created_at.toISOString(),
        plan: free ? 'Free' : row.plan,
        state: free
          ? 'active'
          : status(
              row.subscription_status === 'trialing',
              row.subscription_status === 'cancelled',
              +row.deadline,
              now,
            ),
        deadline: row.deadline.toISOString(),
        usage: {
          outlets: usage('outlets'),
          staff: usage('staff'),
          devices: usage('devices'),
          products: usage('products'),
        },
        lastActive: iso(row.last_active),
        pending: row.pending,
        failed: row.failed,
        conflicts: row.conflicts,
        invoiceSince: iso(row.invoice_due),
      },
    };
  });
}
export async function devices(db: EntityManager, token: string, only: string | null, now: number) {
  const rows = await db.query<DeviceRow[]>('SELECT * FROM platform.devices($1,$2)', [token, only]);
  return rows.map((row): PlatformDevice => ({
    id: row.id,
    shop: row.shop,
    shopName: row.shop_name,
    outlet: row.outlet,
    register: row.register,
    registeredAt: row.registered_at.toISOString(),
    appVersion: row.app_version,
    pending: row.pending,
    failed: row.failed,
    conflicts: row.conflicts,
    lastSync: iso(row.last_sync),
    reportedAt: iso(row.reported_at),
    clockSkew: row.clock_skew,
    health: deviceHealth(row.reported_at, now),
  }));
}

/** Job gagal dan error tujuh hari terakhir, ukuran database dan detak worker. */
export async function records(db: EntityManager) {
  const [size] = await db.query<{ bytes: string; beat: Date | null }[]>(
    "SELECT pg_database_size(current_database()) bytes,(SELECT at FROM platform.heartbeats WHERE name='worker') beat",
  );
  const jobs = await db.query<
    { queue: string; waiting: number; failed: number; last: Date | null }[]
  >(
    `SELECT name queue,count(*) FILTER(WHERE state IN ('created','retry') AND start_after<=now())::int waiting,
 count(*) FILTER(WHERE state='failed' AND completed_on>now()-interval '7 days')::int failed,
 max(completed_on) FILTER(WHERE state='failed') last FROM jobs.job
 WHERE name<>'dead-letter' AND name NOT LIKE '\\_\\_pgboss%' GROUP BY name ORDER BY failed DESC,name`,
  );
  const errors = await db.query<
    {
      method: string;
      route: string;
      kind: string;
      count: number;
      last_at: Date;
      last_request: string;
    }[]
  >(
    `SELECT method,route,kind,sum(count)::int count,max(last_at) last_at,(array_agg(last_request ORDER BY last_at DESC))[1] last_request
 FROM platform.errors WHERE day>(now() AT TIME ZONE 'Asia/Jakarta')::date-7 GROUP BY method,route,kind ORDER BY last_at DESC LIMIT 100`,
  );
  return {
    databaseBytes: Number(size?.bytes ?? 0),
    workerBeat: size?.beat ?? null,
    jobs: jobs.map((job): PlatformServer['jobs'][number] => ({
      queue: job.queue,
      waiting: job.waiting,
      failed: job.failed,
      lastFailed: iso(job.last),
    })),
    errors: errors.map((e): PlatformServer['errors'][number] => ({
      method: e.method,
      route: e.route,
      kind: e.kind,
      count: e.count,
      lastAt: e.last_at.toISOString(),
      lastRequest: e.last_request,
    })),
  };
}
export type ServerError = { method: string; route: string; kind: string; request: string };
/** Hitung error server per hari. Pesan, isi permintaan dan data toko tidak ikut disimpan. */
export async function recordError(db: EntityManager, e: ServerError) {
  await db.query(
    `INSERT INTO platform.errors AS e(day,method,route,kind,last_request)
 VALUES((now() AT TIME ZONE 'Asia/Jakarta')::date,$1,$2,$3,$4) ON CONFLICT(day,method,route,kind)
 DO UPDATE SET count=e.count+1,last_at=now(),last_request=excluded.last_request`,
    [e.method, e.route, e.kind, e.request],
  );
}
/** Tandai worker hidup dan buang catatan error yang lewat 90 hari. */
export async function beat(db: EntityManager, name: string) {
  await db.query(
    'INSERT INTO platform.heartbeats(name) VALUES($1) ON CONFLICT(name) DO UPDATE SET at=now()',
    [name],
  );
  await db.query(
    "DELETE FROM platform.errors WHERE day<(now() AT TIME ZONE 'Asia/Jakarta')::date-90",
  );
}
