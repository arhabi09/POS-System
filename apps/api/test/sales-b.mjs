import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { roundingTests } from './rounding.mjs';
import { weighedTests } from './weighed.mjs';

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
  // Baris yang sama dua kali dalam satu refund ditolak sebagai kesalahan domain.
  await refund(
    [
      { item: line.id, quantity: '1', condition: 'resellable' },
      { item: line.id, quantity: '1', condition: 'resellable' },
    ],
    422,
  );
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
  const { data: swapApproval } = await approve({
    code: 'K02',
    pin: '582031',
    action: 'refund',
    reference: sale.payload.id,
    amount: pcs.price,
  });
  const swap = {
    type: 'exchange',
    sale: helpers.saleOf('2', pcs.price),
    original: {
      approval: swapApproval.approval,
      order: sale.payload.id,
      lines: [{ item: line.id, quantity: '1', condition: 'resellable' }],
      reason: 'Tukar ke dua unit',
    },
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data } = await call('identity/cashier/checkout', swap, session, 201, header);
    assert.equal(data.collect, pcs.price);
    assert.equal(data.refund, '0');
  }
  assert.equal(Number((await balance()).physical), Number(after.physical) - 1);
  const { data: state } = await call('identity/cashier/sales', undefined, session, 200, header);
  const log = async (params = {}) => (await call('audit', { type: 'list', ...params }, owner)).data;
  await call('audit', { type: 'rule', threshold: 5, enabled: true }, owner);
  const count = (await log({ action: 'Refund' })).entries.length;
  assert.equal(count, 3);
  const extra = await sell('3', pcs.price);
  for (let n = 4; n <= 6; n++) {
    const { data: a } = await approve({
      code: 'K02',
      pin: '582031',
      action: 'refund',
      reference: extra.payload.id,
      amount: extra.payload.totals.total,
    });
    const body = {
      order: extra.payload.id,
      lines: [{ item: extra.payload.lines[0].id, quantity: '1', condition: 'resellable' }],
      approval: a.approval,
      reason: 'Audit ' + n,
    };
    await call('identity/cashier/refund', body, session, 201, header);
    const view = await log({ action: 'Refund' });
    assert.equal(view.entries.length, n);
    assert.equal(view.alerts.length, n === 6 ? 1 : 0);
  }
  const view = await log();
  const alert = view.alerts[0];
  assert.equal((await log({ alert: alert.id })).entries.length, 6);
  assert.equal((await log({ q: 'Audit 6' })).entries.length, 1);
  assert.ok(
    view.entries.some(
      (x) =>
        x.action === 'Harga' && x.actor && x.device.startsWith('Web') && x.prior && x.current_value,
    ),
  );
  assert.ok(!JSON.stringify(view).includes('582031'));
  for (const q of ["UPDATE audit.activity SET reason='edit'", 'DELETE FROM audit.activity'])
    await assert.rejects(
      db((tx) => tx.query(q)),
      { code: '42501' },
    );
  const review = { type: 'review', id: alert.id, decision: 'wajar', note: 'Sudah diperiksa' };
  await call('audit', review, owner);
  await call('audit', review, owner, 409);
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
  await roundingTests({ call, session, header, owner, db, approve, helpers });
  await weighedTests({ call, session, header, owner, helpers });
}

// Harga berizin, serah terima shift dan tutup paksa.
export async function shiftControlTests(call, session, header, owner, app, approve, helpers) {
  const { push, event, offer, saleOf } = helpers;
  const db = (work) =>
    app.get(DATA_SOURCE).transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      return work(tx);
    });
  const flagsOf = async (id) =>
    db(async (tx) => (await tx.query('SELECT flags FROM sales.orders WHERE id=$1', [id]))[0].flags);
  const pcs = await offer('0000123', '1');
  const cheaper = String(Number(pcs.price) - 1000);
  const priced = saleOf('1', cheaper);
  const [line] = priced.payload.lines;
  const { data: ok } = await approve({
    code: 'K02',
    pin: '582031',
    action: 'price',
    reference: line.id,
    amount: cheaper,
  });
  const withOverride = (s, approval) => {
    const payload = { ...s.payload, lines: [{ ...s.payload.lines[0], override: { approval } }] };
    return { ...event('sales.order.completed', payload), dependsOn: s.dependsOn };
  };
  assert.deepEqual(await push([withOverride(priced, ok.approval)]), ['accepted']);
  assert.deepEqual(await flagsOf(priced.payload.id), []);
  const other = saleOf('1', cheaper);
  const { data: elsewhere } = await approve({
    code: 'K02',
    pin: '582031',
    action: 'price',
    reference: randomUUID(),
    amount: cheaper,
  });
  assert.deepEqual(await push([withOverride(other, elsewhere.approval)]), ['accepted']);
  assert.deepEqual(await flagsOf(other.payload.id), ['price_review']);

  const { data: state } = await call('identity/cashier/sales', undefined, session, 200, header);
  const shift = state.shift.id;
  const expected = await db(
    async (tx) =>
      (
        await tx.query(
          "SELECT sum(CASE WHEN kind IN ('out','refund') THEN -amount ELSE amount END)::int e FROM cash_management.drawer_movements WHERE shift_id=$1",
          [shift],
        )
      )[0].e,
  );
  const short = Math.floor(expected / 1000) * 1000 - 1000;
  const counted = { 1000: String(short / 1000) };
  const handover = (approval) =>
    event('shift.handover', {
      shift,
      to: 'K02',
      counted,
      countedTotal: String(short),
      expected: String(expected),
      reason: 'Uang kertas robek',
      ...(approval ? { approval } : {}),
    });
  assert.deepEqual(await push([handover()]), ['rejected']);
  const { data: h } = await approve({
    code: 'K02',
    pin: '582031',
    action: 'handover',
    reference: shift,
    amount: String(expected - short),
  });
  assert.deepEqual(await push([handover(h.approval)]), ['accepted']);
  await db(async (tx) => {
    const [row] = await tx.query(
      "SELECT s.cashier=p.membership_id ok FROM sales.shifts s, identity.employee_pins p WHERE s.id=$1 AND p.code='K02'",
      [shift],
    );
    assert.equal(row.ok, true);
    const [saved] = await tx.query('SELECT reason FROM sales.handovers WHERE shift_id=$1', [shift]);
    assert.equal(saved.reason, 'Uang kertas robek');
  });

  await call(`sales/shifts/${shift}/close`, { reason: 'Kasir pulang mendadak' }, owner);
  const { data: after } = await call('identity/cashier/sales', undefined, session, 200, header);
  assert.equal(after.shift, null);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const { data: day } = await call(
    `sales/${owner.active.outlets[0]}?date=${today}`,
    undefined,
    owner,
  );
  const row = day.shifts.find((s) => s.id === shift);
  assert.equal(row.forcedReason, 'Kasir pulang mendadak');
  assert.equal(row.voids, 1);
  assert.ok(Number(row.refunds) > 0);
  process.stdout.write('Harga berizin, serah terima dan tutup paksa lulus.\n');
}
