import type { EntityManager } from 'typeorm';
import type { Checkout, Pricing } from '@pos/contracts';
import { limits, status } from '../domain/billing.js';
export async function startTrial(db: EntityManager, tid: string, plan: string) {
  await db.query('INSERT INTO subscription.subscriptions(tenant_id,plan) VALUES($1,$2)', [
    tid,
    plan,
  ]);
  await db.query('INSERT INTO subscription.calendar VALUES($1)', [tid]);
}
export async function subscription(db: EntityManager, lock = false) {
  const s = await readSubscription(db, lock);
  if (s?.prepaid && +s.at >= +s.deadline) {
    await activate(db);
    return readSubscription(db, lock);
  }
  return s;
}
async function readSubscription(db: EntityManager, lock: boolean) {
  const [row] = await db.query<
    {
      tenant_id: string;
      ends: Date | null;
      plan: Checkout['plan'];
      months: Checkout['months'];
      packs: Checkout['addons'];
      prepaid: boolean;
      contract: number | null;
      upcoming: Checkout | null;
      started: Date;
      deadline: Date;
      automatic: boolean;
      status: string;
      at: Date;
      pricing: Pricing;
    }[]
  >(
    `SELECT s.*,coalesce(ends,trial_ends_at) deadline,clock_timestamp() at,p.body pricing FROM subscription.subscriptions s CROSS JOIN subscription.prices p ${lock ? 'FOR NO KEY UPDATE OF s' : 'FOR KEY SHARE OF s'}`,
  );
  if (!row) return undefined;
  row.pricing.monthly.Enterprise = row.contract;
  const free = row.status === 'free';
  if (free) {
    row.plan = 'Lite';
    row.packs = { outlets: 0, staff: 0, devices: 0, products: 0 };
  }
  const trial = row.status === 'trialing';
  const state = free ? 'active' : status(trial, row.status === 'cancelled', +row.deadline, +row.at);
  const choice = { plan: row.plan, months: row.months, addons: row.packs };
  return {
    ...row,
    free,
    started: trial ? new Date(+row.deadline - 14 * 86400000) : row.started,
    choice,
    state,
    limits: limits(choice, row.pricing),
    enabled: state !== 'expired' && state !== 'suspended',
  };
}
export async function quota(db: EntityManager, key: keyof Checkout['addons']) {
  const sub = await subscription(db);
  return sub?.limits[key] ?? Infinity;
}

async function activate(db: EntityManager) {
  await db.query(
    `UPDATE subscription.subscriptions SET started=ends,ends=ends+make_interval(months=>(upcoming->>'months')::int),months=(upcoming->>'months')::int,packs=upcoming->'addons',plan=upcoming->>'plan',prepaid=false,upcoming=null WHERE prepaid AND ends<=clock_timestamp()`,
  );
}

// Perangkat yang belum menerima pembatasan masih dapat mempunyai struk dalam otorisasi 24 jam.
export async function restrictedSince(db: EntityManager, device: string) {
  const sub = await subscription(db);
  if (!sub) return 0;
  if (sub.enabled) return null;
  const cutoff = +sub.deadline + (sub.state === 'suspended' ? 7 * 86400000 : 0);
  const event = 'restricted:' + device + ':' + String(cutoff);
  await db.query(
    "INSERT INTO subscription.events(tenant_id,event,body) VALUES($1,$2,jsonb_build_object('device',$3::text)) ON CONFLICT DO NOTHING",
    [sub.tenant_id, event, device],
  );
  const [observed] = await db.query<{ created: Date; last: Date | null }[]>(
    `SELECT created,(SELECT max(validated_at) FROM identity.device_sessions WHERE device_id=$1 AND validated_at<$2) AS last FROM subscription.events WHERE event=$3`,
    [device, new Date(cutoff), event],
  );
  if (!observed?.last) return cutoff;
  return Math.max(cutoff, Math.min(+observed.created, +observed.last + 86400000));
}
