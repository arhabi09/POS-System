import { DomainError } from '@pos/backend-shared-kernel';
import type { ShiftEntries } from '@pos/contracts';
import type { EntityManager } from 'typeorm';
import type { SalesContext } from './context.js';

/**
 * Isi laci dan rekap satu shift per ID transaksi. Aplikasi kasir menggabungkannya dengan catatan
 * perangkat agar pembayaran meja, setoran dari dashboard dan event tertunda dihitung tepat sekali.
 */
export async function shiftEntries(
  db: EntityManager,
  ctx: SalesContext,
  shift: string,
): Promise<ShiftEntries> {
  const [own] = await db.query<unknown[]>(
    'SELECT 1 FROM sales.shifts WHERE id=$1 AND register_id=$2',
    [shift, ctx.register],
  );
  if (!own)
    throw new DomainError('SALES_SHIFT_NOT_FOUND', 'Shift tidak ditemukan untuk terminal ini.');
  const entries = await db.query<ShiftEntries['entries']>(
    `SELECT id,kind,trim_scale(amount)::text amount FROM (
 SELECT id,kind,amount FROM cash_management.drawer_movements WHERE shift_id=$1 AND kind<>'opening'
 UNION ALL
 SELECT r.order_id,v.channel,sum(r.amount) FROM payment.reports r JOIN payment.operations o USING(tenant_id,id)
 JOIN payment.method_versions v ON v.tenant_id=r.tenant_id AND v.outlet_id=r.outlet_id AND v.method_id=r.method_id AND v.version=r.version
 LEFT JOIN payment.decisions d ON d.tenant_id=r.tenant_id AND d.report_id=r.id
 WHERE o.shift_id=$1 AND d.accepted IS NOT FALSE GROUP BY r.order_id,v.channel
 UNION ALL
 SELECT c.order_id,'credit',c.amount FROM sales.receivables c JOIN sales.orders o ON o.id=c.order_id
 WHERE o.shift_id=$1 AND c.kind<>'digital'
 UNION ALL
 SELECT id,'void',total FROM sales.voids WHERE shift_id=$1
 UNION ALL
 SELECT id,'returned',amount FROM sales.refunds WHERE shift_id=$1) x ORDER BY id,kind`,
    [shift],
  );
  return { entries };
}
