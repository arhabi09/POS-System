import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';

// Snapshot katalog untuk jualan offline dan atribusi kasir penjualan offline.
export async function offlineTests(call, session, header, owner, app, helpers) {
  const { push, event, saleOf } = helpers;
  const db = (work) =>
    app.get(DATA_SOURCE).transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      return work(tx);
    });
  const { data: snap } = await call('identity/cashier/snapshot', undefined, session, 200, header);
  const mineral = snap.items.find((i) => i.name === 'Mineral');
  assert.ok(mineral.units.some((u) => u.supplier.includes('0000123')));
  assert.ok(!JSON.stringify(snap).includes('average'));
  assert.ok(snap.stock.some((s) => s.variant === mineral.variantId));
  assert.match(snap.version, /^[0-9a-f]{64}$/);
  const { data: same } = await call(
    `identity/cashier/snapshot?version=${snap.version}`,
    undefined,
    session,
    200,
    header,
  );
  assert.equal(same.unchanged, true);
  assert.equal(same.items, undefined);

  // Penjualan offline kasir K02 dikirim belakangan oleh sesi kasir lain.
  const shift = randomUUID();
  const open = event('shift.opened', {
    shift,
    openedAt: new Date().toISOString(),
    openingCash: '0',
  });
  assert.deepEqual(await push([open]), ['accepted']);
  const k02 = await db(
    async (tx) =>
      (await tx.query("SELECT membership_id mid FROM identity.employee_pins WHERE code='K02'"))[0]
        .mid,
  );
  const base = saleOf('1', mineral.units[0].price);
  const as = (cashier) => {
    const ids = base.payload.lines.map(() => randomUUID());
    const payload = {
      ...base.payload,
      id: randomUUID(),
      shift,
      cashier,
      lines: base.payload.lines.map((l, i) => ({ ...l, id: ids[i] })),
      totals: {
        ...base.payload.totals,
        lines: base.payload.totals.lines.map((t, i) => ({ ...t, id: ids[i] })),
      },
      receipt: base.payload.receipt.replace(
        /-\d{4}$/,
        '-' + String(Math.floor(Math.random() * 9000) + 1000),
      ),
    };
    return { ...event('sales.order.completed', payload), dependsOn: [open.eventId] };
  };
  const offline = as(k02);
  assert.deepEqual(await push([offline]), ['accepted']);
  const cashier = await db(
    async (tx) =>
      (await tx.query('SELECT cashier FROM sales.orders WHERE id=$1', [offline.payload.id]))[0]
        .cashier,
  );
  assert.equal(cashier, k02);
  assert.deepEqual(await push([as(randomUUID())]), ['rejected']);
  // Kasir dinonaktifkan sebelum penjualan offline-nya terkirim: tetap dicatat dan ditinjau.
  const access = (status) =>
    call(
      'team/access',
      {
        id: k02,
        roles: ['Kasir'],
        allowed: ['sales.void.approve', 'sales.refund.approve', 'sales.price.approve'],
        denied: [],
        outlets: [owner.active.outlets[0]],
        status,
      },
      owner,
    );
  await access('suspended');
  const late = as(k02);
  assert.deepEqual(await push([late]), ['accepted']);
  const flags = await db(
    async (tx) =>
      (await tx.query('SELECT flags FROM sales.orders WHERE id=$1', [late.payload.id]))[0].flags,
  );
  assert.ok(flags.includes('cashier_review'));
  await access('active');
  process.stdout.write('Snapshot offline dan atribusi kasir lulus.\n');
}
