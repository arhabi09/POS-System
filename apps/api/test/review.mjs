import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { canonicalJson } from '@pos/business-logic';

// Status perangkat, bukti konflik, antrean tinjau dan persetujuan stok minus.
export async function reviewTests(call, session, header, owner, app, approve, helpers) {
  const { push, saleOf } = helpers;
  const outlet = owner.active.outlets[0];
  const now = new Date().toISOString();
  await call(
    'sync/status',
    { pending: 2, failed: 1, lastSync: now, deviceTime: now, appVersion: '1.0.0' },
    session,
    201,
    header,
  );
  const { data: devices } = await call(`sales/${outlet}/devices`, undefined, owner);
  const me = devices.find((d) => d.device === header['x-device-id']);
  assert.equal(me.pending, 2);
  assert.equal(me.appVersion, '1.0.0');
  assert.equal(me.stale, false);

  const { data: state } = await call('identity/cashier/sales', undefined, session, 200, header);
  const shift = state.shift.id;
  const base = saleOf(
    '1',
    (
      await call(
        'identity/cashier/catalog',
        { query: '0000123', quantity: '1' },
        session,
        201,
        header,
      )
    ).data[0].price,
  );
  const sale = { ...base, payload: { ...base.payload, shift }, dependsOn: [] };
  sale.payloadHash = createHash('sha256').update(canonicalJson(sale.payload)).digest('hex');
  assert.deepEqual(await push([sale]), ['accepted']);
  const changed = {
    ...sale.payload,
    payment: { tendered: String(Number(sale.payload.payment.tendered) + 1000), change: '1000' },
  };
  const conflict = {
    ...sale,
    payload: changed,
    payloadHash: createHash('sha256').update(canonicalJson(changed)).digest('hex'),
  };
  assert.deepEqual(await push([conflict]), ['conflict']);
  assert.deepEqual(await push([conflict]), ['conflict']);

  // Ringkasan hari dan detail transaksi untuk dashboard.
  const { data: day } = await call(
    `sales/${outlet}?date=${state.shift.businessDate}`,
    undefined,
    owner,
  );
  assert.ok(day.summary.products.length > 0);
  assert.ok(Number(day.summary.revenue) > 0);
  assert.ok(Number(day.summary.cost) >= 0);
  const { data: detail } = await call(
    `sales/${outlet}/orders/${sale.payload.id}`,
    undefined,
    owner,
  );
  assert.equal(detail.lines.length, sale.payload.lines.length);
  assert.equal(detail.total, sale.payload.totals.total);
  assert.equal(detail.lines[0].refunded, '0');
  await call(`sales/${outlet}/orders/0193b2c0-0000-7000-8000-000000000099`, undefined, owner, 404);
  const { data: queue } = await call(`sales/${outlet}/review`, undefined, owner);
  assert.equal(queue.conflicts.filter((c) => c.eventId === sale.eventId).length, 1);
  const flagged = queue.orders[0];
  assert.ok(flagged.flags.length > 0);
  await call(
    'sales/reviews',
    { kind: 'order', id: '0193b2c0-0000-7000-8000-000000000099', note: 'x' },
    owner,
    404,
  );
  await call('sales/reviews', { kind: 'order', id: flagged.id, note: 'Sudah dicek' }, owner);
  await call('sales/reviews', { kind: 'order', id: flagged.id, note: 'Sudah dicek' }, owner);
  const { data: after } = await call(`sales/${outlet}/review`, undefined, owner);
  assert.ok(!after.orders.some((o) => o.id === flagged.id));

  // Persetujuan stok minus tercatat pada pesanan.
  const stocked = saleOf('1', base.payload.lines[0].price);
  const { data: a } = await approve({
    code: 'K02',
    pin: '582031',
    action: 'stock',
    reference: stocked.payload.id,
    amount: stocked.payload.totals.total,
  });
  const payload = { ...stocked.payload, shift, stockApproval: a.approval };
  const withApproval = {
    ...stocked,
    payload,
    dependsOn: [],
    payloadHash: createHash('sha256').update(canonicalJson(payload)).digest('hex'),
  };
  assert.deepEqual(await push([withApproval]), ['accepted']);
  const recorded = await app.get(DATA_SOURCE).transaction(async (tx) => {
    await selectTenant(tx, owner.active.id);
    return (await tx.query('SELECT stock_approval FROM sales.orders WHERE id=$1', [payload.id]))[0]
      .stock_approval;
  });
  assert.equal(recorded, a.approval);
  process.stdout.write('Status perangkat, konflik, tinjau dan persetujuan stok lulus.\n');
}
