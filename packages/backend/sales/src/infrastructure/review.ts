import type { ReviewQueue } from '@pos/contracts';
import type { EntityManager } from 'typeorm';

/** Status terakhir setiap terminal outlet; lama tidak melapor bila lebih dari 15 menit. */
export async function devices(db: EntityManager, oid: string) {
  return db.query<
    {
      device: string;
      register: string;
      cashier: string | null;
      pending: number;
      failed: number;
      lastSync: string | null;
      reportedAt: string | null;
      stale: boolean;
      clockSkew: boolean;
      appVersion: string | null;
    }[]
  >(
    `SELECT d.id device,r.name register,m.display_name cashier,coalesce(s.pending,0) pending,coalesce(s.failed,0) failed,
 s.last_sync::text "lastSync",s.reported_at::text "reportedAt",
 coalesce(s.reported_at<clock_timestamp()-interval '15 minutes',true) stale,
 coalesce(abs(extract(epoch FROM s.device_time-s.reported_at))>300,false) "clockSkew",s.app_version "appVersion"
 FROM identity.devices d JOIN core.registers r ON r.id=d.register_id
 LEFT JOIN sync.device_status s ON s.device_id=d.id LEFT JOIN core.tenant_memberships m ON m.id=s.membership_id
 WHERE d.outlet_id=$1 AND d.revoked_at IS NULL ORDER BY r.name`,
    [oid],
  );
}

/** Penjualan bertanda dan bukti konflik outlet yang belum ditinjau. */
export async function reviewQueue(db: EntityManager, oid: string): Promise<ReviewQueue> {
  const orders = await db.query<ReviewQueue['orders']>(
    `SELECT o.id,o.receipt,m.display_name cashier,trim_scale(o.total)::text total,o.flags,o.stock_approval IS NOT NULL "stockApproved",
 o.occurred_at::text "occurredAt" FROM sales.orders o JOIN core.tenant_memberships m ON m.id=o.cashier
 WHERE o.outlet_id=$1 AND o.flags<>'{}' AND NOT EXISTS(SELECT 1 FROM sales.reviews v WHERE v.kind='order' AND v.subject=o.id)
 ORDER BY o.occurred_at DESC LIMIT 200`,
    [oid],
  );
  const conflicts = await db.query<ReviewQueue['conflicts']>(
    `SELECT c.id,c.event_id "eventId",c.type,r.name device,c.received_at::text received,c.message,
 c.payload->>'receipt' receipt,c.payload#>>'{totals,total}' total FROM sync.conflicts c
 JOIN identity.devices d ON d.id=c.device_id JOIN core.registers r ON r.id=d.register_id
 WHERE d.outlet_id=$1 AND NOT EXISTS(SELECT 1 FROM sales.reviews v WHERE v.kind='conflict' AND v.subject=c.id)
 ORDER BY c.received_at DESC LIMIT 200`,
    [oid],
  );
  return { orders, conflicts };
}

/** Outlet pemilik subjek tinjauan, atau null bila tidak ada. */
export async function reviewOutlet(db: EntityManager, kind: 'order' | 'conflict', id: string) {
  const [row] = await db.query<{ oid: string }[]>(
    kind === 'order'
      ? 'SELECT outlet_id oid FROM sales.orders WHERE id=$1'
      : 'SELECT d.outlet_id oid FROM sync.conflicts c JOIN identity.devices d ON d.id=c.device_id WHERE c.id=$1',
    [id],
  );
  return row?.oid ?? null;
}

export async function markReviewed(
  db: EntityManager,
  tid: string,
  mid: string,
  input: { kind: 'order' | 'conflict'; id: string; note: string },
) {
  await db.query(
    'INSERT INTO sales.reviews(tenant_id,kind,subject,note,reviewed_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
    [tid, input.kind, input.id, input.note, mid],
  );
}
