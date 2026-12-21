import { AuthorizationError, DomainError } from '@pos/backend-shared-kernel';
import type { approvalActions } from '@pos/contracts';
import type { EntityManager } from 'typeorm';

import type { SalesContext } from './context.js';

type Action = (typeof approvalActions)[number] | 'credit';
const needed: Record<Action, string> = {
  credit: 'credit.approve',
  void: 'sales.void.approve',
  refund: 'sales.refund.approve',
  price: 'sales.price.approve',
  handover: 'sales.price.approve',
  stock: 'sales.price.approve',
};

/** Persetujuan sekali pakai dari supervisor yang memasukkan PIN di perangkat kasir. */
export async function createApproval(
  db: EntityManager,
  ctx: SalesContext,
  approver: { mid: string; permissions: string[]; owner: boolean },
  input: { action: Action; reference: string; amount: string },
): Promise<string> {
  if (!approver.owner && approver.mid === ctx.mid)
    throw new AuthorizationError('SALES_SELF_APPROVAL', 'Minta persetujuan dari supervisor lain.');
  if (!approver.owner && !approver.permissions.includes(needed[input.action]))
    throw new AuthorizationError('SALES_APPROVER_DENIED', 'Supervisor tidak berwenang menyetujui.');
  const [row] = await db.query<{ id: string }[]>(
    `INSERT INTO sales.approvals(tenant_id,action,reference,amount,requested_by,approved_by,device_id)
 VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [ctx.tid, input.action, input.reference, input.amount, ctx.mid, approver.mid, ctx.did],
  );
  if (!row) throw new DomainError('SALES_APPROVAL_INVALID', 'Persetujuan gagal dibuat.');
  return row.id;
}

/** Tandai persetujuan terpakai. Gagal bila tidak cocok, sudah dipakai atau lebih dari 10 menit. */
export async function useApproval(
  db: EntityManager,
  ctx: Pick<SalesContext, 'mid' | 'did'>,
  id: string,
  action: Action,
  reference: string,
): Promise<{ approver: string; amount: string }> {
  // TypeORM mengembalikan [baris, jumlah] untuk UPDATE ... RETURNING.
  const [rows] = await db.query<[{ approver: string; amount: string }[], number]>(
    `UPDATE sales.approvals SET used_at=clock_timestamp() WHERE id=$1 AND action=$2 AND reference=$3 AND requested_by=$4 AND device_id=$5 AND used_at IS NULL
 AND created>clock_timestamp()-interval '10 minutes' RETURNING approved_by approver,trim_scale(amount)::text amount`,
    [id, action, reference, ctx.mid, ctx.did],
  );
  const row = rows[0];
  if (!row)
    throw new DomainError(
      'SALES_APPROVAL_INVALID',
      'Persetujuan tidak berlaku atau sudah dipakai.',
    );
  return row;
}
