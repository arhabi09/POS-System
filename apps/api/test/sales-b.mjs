import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';

// Persetujuan supervisor lewat PIN di perangkat kasir.
export async function approvalTests(call, session, header, owner, app) {
  const outlet = owner.active.outlets[0];
  const approve = (body, status = 201) =>
    call('identity/cashier/approve', body, session, status, header);
  const request = {
    code: 'K02',
    pin: '582031',
    action: 'void',
    reference: randomUUID(),
    amount: '1000',
  };
  // K02 belum punya izin persetujuan.
  await approve(request, 403);
  // Kasir tidak boleh menyetujui dirinya sendiri.
  await approve({ ...request, code: 'K01' }, 403);
  const supervisor = await app.get(DATA_SOURCE).transaction(async (tx) => {
    await selectTenant(tx, owner.active.id);
    const [row] = await tx.query(
      "SELECT membership_id mid FROM identity.employee_pins WHERE code='K02'",
    );
    return row.mid;
  });
  await call(
    'team/access',
    {
      id: supervisor,
      roles: ['Kasir'],
      allowed: ['sales.void.approve', 'sales.refund.approve', 'sales.price.approve'],
      denied: [],
      outlets: [outlet],
      status: 'active',
    },
    owner,
  );
  await approve({ ...request, pin: '000001' }, 401);
  const { data } = await approve(request);
  assert.match(data.approval, /^[0-9a-f-]{36}$/);
  process.stdout.write('Persetujuan supervisor lulus.\n');
  return { approve };
}
