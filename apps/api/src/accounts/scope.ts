import { UnauthorizedException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { selectTenant } from '@pos/backend-core';
import type { SalesContext } from '@pos/backend-sales';
import { cashier } from './terminals.js';
type Verified = { tid: string; did: string; oid: string; sid: string; mid: string };

/** Membuka transaksi kasir dan memastikan sesi, perangkat dan izin masih berlaku. */
export async function scope(db: EntityManager, v: Verified, sync = false): Promise<SalesContext> {
  await selectTenant(db, v.tid);
  const [row] = await db.query<{ register: string }[]>(
    `SELECT d.register_id register FROM identity.device_sessions s JOIN identity.devices d ON s.device_id=d.id
 WHERE s.id=$1 AND d.id=$2 AND d.outlet_id=$3 AND s.membership_id=$4 AND s.ended_at IS NULL AND d.revoked_at IS NULL`,
    [v.sid, v.did, v.oid, v.mid],
  );
  if (!row) throw new UnauthorizedException();
  const profile = await cashier(db, v.mid, v.oid, sync);
  return {
    tid: v.tid,
    oid: v.oid,
    did: v.did,
    register: row.register,
    mid: v.mid,
    permissions: profile.permissions,
  };
}
