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

// Refund tunai dengan HPP asli dan void keranjang.
export async function refundTests(call, session, header, owner, app, approve, helpers) {
  const { push, event, offer, storeStock, sell } = helpers;
  const db = (work) =>
    app.get(DATA_SOURCE).transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      return work(tx);
    });
  const pcs = await offer('0000123', '1');
  await call(
    'inventory',
    {
      outlet: owner.active.outlets[0],
      actions: [
        {
          kind: 'in',
          requestId: randomUUID(),
          variant: pcs.variantId,
          location: 'store',
          quantity: '20',
          cost: '10000',
          reason: 'Stok uji refund',
        },
      ],
    },
    owner,
  );
  const sale = await sell('3', pcs.price);
  const [line] = sale.payload.lines;
  const balance = async () =>
    (await call('identity/cashier/inventory', { variant: pcs.variantId }, session, 201, header))
      .data.items[0].store;
  const before = await balance();
  const { data: receipt } = await call(
    `identity/cashier/receipts/${sale.payload.receipt}`,
    undefined,
    session,
    200,
    header,
  );
  assert.equal(receipt.items[0].refunded, '0');
  const perUnit = Number(sale.payload.totals.total) / 3;
  const refund = async (lines, status = 201, amount = String(perUnit * 3)) => {
    const { data: a } = await approve({
      code: 'K02',
      pin: '582031',
      action: 'refund',
      reference: sale.payload.id,
      amount,
    });
    return call(
      'identity/cashier/refund',
      { order: sale.payload.id, lines, reason: 'Barang cacat', approval: a.approval },
      session,
      status,
      header,
    );
  };
  const { data: first } = await refund([{ item: line.id, quantity: '1', condition: 'resellable' }]);
  assert.equal(first.amount, String(perUnit));
  await refund([{ item: line.id, quantity: '1', condition: 'damaged' }]);
  await refund([{ item: line.id, quantity: '2', condition: 'resellable' }], 422);
  const after = await balance();
  assert.equal(Number(after.physical), Number(before.physical) + 2);
  assert.equal(Number(after.damaged), Number(before.damaged) + 1);
  await db(async (tx) => {
    const [cost] = await tx.query(
      'SELECT (amount/delta)::numeric(19,2)::text c FROM inventory.stock_movements WHERE id=$1',
      [line.id],
    );
    const back = await tx.query(
      "SELECT (amount/delta)::numeric(19,2)::text c FROM inventory.stock_movements WHERE kind='return' AND variant_id=$1 ORDER BY created DESC LIMIT 2",
      [pcs.variantId],
    );
    assert.deepEqual(
      back.map((r) => r.c),
      [cost.c, cost.c],
    );
    const [j] = await tx.query(
      "SELECT sum(e.amount)::int s FROM accounting.event_journals e JOIN sales.refunds r ON r.id=e.source WHERE r.order_id=$1 AND e.credit='1101'",
      [sale.payload.id],
    );
    assert.equal(j.s, perUnit * 2);
    const [d] = await tx.query(
      "SELECT sum(amount)::int s FROM cash_management.drawer_movements WHERE kind='refund' AND reason=$1",
      [sale.payload.receipt],
    );
    assert.equal(d.s, perUnit * 2);
  });
  // Persetujuan untuk pesanan lain tidak berlaku.
  const { data: wrong } = await approve({
    code: 'K02',
    pin: '582031',
    action: 'refund',
    reference: randomUUID(),
    amount: '999999',
  });
  await call(
    'identity/cashier/refund',
    {
      order: sale.payload.id,
      lines: [{ item: line.id, quantity: '1', condition: 'resellable' }],
      reason: 'x',
      approval: wrong.approval,
    },
    session,
    422,
    header,
  );

  // Void keranjang: tercatat tanpa stok atau jurnal; persetujuan tidak bisa dipakai ulang.
  const { data: state } = await call('identity/cashier/sales', undefined, session, 200, header);
  const voidId = randomUUID();
  const { data: va } = await approve({
    code: 'K02',
    pin: '582031',
    action: 'void',
    reference: voidId,
    amount: pcs.price,
  });
  const voidPayload = (id) => ({
    id,
    shift: state.shift.id,
    lines: [{ ...line, id: randomUUID() }],
    total: pcs.price,
    reason: 'Pelanggan batal',
    approval: va.approval,
  });
  const stockBefore = await storeStock(pcs.variantId);
  assert.deepEqual(await push([event('sales.cart.voided', voidPayload(voidId))]), ['accepted']);
  assert.deepEqual(await push([event('sales.cart.voided', voidPayload(randomUUID()))]), [
    'rejected',
  ]);
  assert.equal(await storeStock(pcs.variantId), stockBefore);
  process.stdout.write('Refund, HPP asli, laci, jurnal dan void lulus.\n');
}
