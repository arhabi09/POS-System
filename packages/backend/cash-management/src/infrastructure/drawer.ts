import { DomainError } from '@pos/backend-shared-kernel';
import type { EntityManager } from 'typeorm';

export type DrawerEntry = {
  id: string;
  shift: string;
  kind: 'opening' | 'sale' | 'in' | 'out' | 'refund';
  amount: string;
  reason: string;
  actor: string;
  businessDate: string;
};
export async function recordDrawer(db: EntityManager, tid: string, e: DrawerEntry) {
  if (e.kind === 'out') {
    const [policy] = await db.query<unknown[]>(
      'SELECT 1 FROM cash_management.cash_policies p JOIN sales.shifts s USING(tenant_id,outlet_id) WHERE s.id=$1',
      [e.shift],
    );
    if (policy)
      throw new DomainError(
        'CASH_REQUEST_REQUIRED',
        'Gunakan pengajuan biaya sesuai aturan kas kecil.',
      );
  }
  return insertDrawer(db, tid, e);
}
export async function insertDrawer(db: EntityManager, tid: string, e: DrawerEntry) {
  await db.query(
    `INSERT INTO cash_management.drawer_movements(tenant_id,id,shift_id,kind,amount,reason,actor,business_date)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [tid, e.id, e.shift, e.kind, e.amount, e.reason, e.actor, e.businessDate],
  );
}
/** Kas seharusnya: kas awal + penjualan tunai bersih + kas masuk − kas keluar. */
export async function drawerExpected(db: EntityManager, shift: string): Promise<string> {
  const [row] = await db.query<{ expected: string }[]>(
    `SELECT trim_scale(coalesce(sum(CASE WHEN kind IN ('out','refund') THEN -amount ELSE amount END),0))::text expected
 FROM cash_management.drawer_movements WHERE shift_id=$1`,
    [shift],
  );
  return row?.expected ?? '0';
}
