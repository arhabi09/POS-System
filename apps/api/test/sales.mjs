import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { calculateCart, canonicalJson } from '@pos/business-logic';

// Alur penjualan kasir lewat sinkronisasi: shift, kas, penjualan, idempotensi dan tutup shift.
export async function salesTests(call, session, header, owner, app) {
  const did = header['x-device-id'];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  let seq = 0;
  const event = (type, payload, extra = {}) => ({
    eventId: randomUUID(),
    deviceSeq: ++seq,
    type,
    occurredAt: new Date().toISOString(),
    businessDate: today,
    dependsOn: [],
    payloadHash: createHash('sha256').update(canonicalJson(payload)).digest('hex'),
    payload,
    ...extra,
  });
  const push = async (events) =>
    (
      await call(
        'sync/push',
        { deviceId: did, schemaVersion: 1, deviceTime: new Date().toISOString(), events },
        session,
        201,
        header,
      )
    ).data.events.map((r) => r.status);
  const offer = async (query, quantity) =>
    (await call('identity/cashier/catalog', { query, quantity }, session, 201, header)).data[0];
  const storeStock = async (variant) =>
    (await call('identity/cashier/inventory', { variant }, session, 201, header)).data.items[0]
      .store.physical;

  const { data: state } = await call('identity/cashier/sales', undefined, session, 200, header);
  assert.equal(state.shift, null);
  const pcs = await offer('0000123', '9');
  const box = await offer('0099', '1');
  assert.equal(box.variantId, pcs.variantId);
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
          quantity: '30',
          cost: '10000',
          reason: 'Stok uji penjualan',
        },
      ],
    },
    owner,
  );
  const before = Number(await storeStock(pcs.variantId));

  const shift = randomUUID();
  const open = event('shift.opened', {
    shift,
    openedAt: new Date().toISOString(),
    openingCash: '100000',
  });
  const cashIn = event(
    'cash.moved',
    { id: randomUUID(), shift, direction: 'in', amount: '50000', reason: 'Tambah receh' },
    { dependsOn: [open.eventId] },
  );
  const lines = [
    {
      id: randomUUID(),
      variant: box.variantId,
      unit: box.unitId,
      factor: '12',
      quantity: '1',
      price: '200000',
      discount: { kind: 'amount', value: '0' },
    },
    {
      id: randomUUID(),
      variant: pcs.variantId,
      unit: pcs.unitId,
      factor: '1',
      quantity: '9',
      price: '20000',
      discount: { kind: 'percent', value: '10' },
    },
  ];
  const cart = {
    lines: lines.map(({ id, price, quantity, discount }) => ({ id, price, quantity, discount })),
    discount: { kind: 'amount', value: '0' },
    serviceRate: '0',
    taxRate: '0',
    taxIncluded: false,
  };
  const totals = calculateCart(cart);
  const receipt = `${state.settings.outletCode}-${state.settings.registerCode}-${today.slice(2).replaceAll('-', '')}-0001`;
  const salePayload = {
    id: randomUUID(),
    shift,
    receipt,
    cashier: state.cashier,
    lines,
    discount: cart.discount,
    serviceRate: '0',
    taxRate: '0',
    taxIncluded: false,
    totals,
    payment: { tendered: '400000', change: String(400000 - Number(totals.total)) },
  };
  const sale = event('sales.order.completed', salePayload, { dependsOn: [open.eventId] });

  // Penjualan sebelum shift diterima server harus ditunda.
  assert.deepEqual(await push([sale]), ['retry']);
  assert.deepEqual(await push([open, cashIn, sale]), ['accepted', 'accepted', 'accepted']);
  for (let i = 0; i < 3; i++)
    assert.deepEqual(await push([open, cashIn, sale]), ['duplicate', 'duplicate', 'duplicate']);
  const changed = {
    ...salePayload,
    payment: { tendered: '500000', change: String(500000 - Number(totals.total)) },
  };
  assert.deepEqual(
    await push([
      {
        ...sale,
        payload: changed,
        payloadHash: createHash('sha256').update(canonicalJson(changed)).digest('hex'),
      },
    ]),
    ['conflict'],
  );
  const tampered = {
    ...salePayload,
    id: randomUUID(),
    receipt: receipt.replace(/0001$/, '0002'),
    totals: { ...totals, total: '1' },
  };
  assert.deepEqual(await push([event('sales.order.completed', tampered)]), ['rejected']);

  assert.equal(Number(await storeStock(pcs.variantId)), before - 21);
  const { data: next } = await call('identity/cashier/sales', undefined, session, 200, header);
  assert.equal(next.shift.id, shift);
  assert.equal(next.lastReceipt, 1);

  await app.get(DATA_SOURCE).transaction(async (tx) => {
    await selectTenant(tx, owner.active.id);
    const orders = await tx.query('SELECT flags FROM sales.orders WHERE shift_id=$1', [shift]);
    assert.equal(orders.length, 1);
    // Diskon 10% melebihi batas outlet 0% untuk kasir, stok cukup.
    assert.deepEqual(orders[0].flags, ['price_review']);
    const [j] = await tx.query(
      "SELECT sum(amount)::int s FROM accounting.event_journals WHERE source=$1 AND debit='1101'",
      [salePayload.id],
    );
    assert.equal(j.s, Number(totals.total));
    const [cogs] = await tx.query(
      "SELECT count(*)::int n FROM accounting.stock_journals j JOIN inventory.stock_movements m ON m.id=j.movement WHERE m.kind='sale' AND j.debit='5101' AND m.reason=$1",
      [receipt],
    );
    assert.equal(cogs.n, 2);
    const [pay] = await tx.query('SELECT count(*)::int n FROM payment.payments WHERE order_id=$1', [
      salePayload.id,
    ]);
    assert.equal(pay.n, 1);
  });

  const expected = String(100000 + 50000 + Number(totals.total));
  const counted = { 100000: String(Math.floor(Number(expected) / 100000)) };
  const rest = Number(expected) % 100000;
  const close = (countedTotal, map) =>
    event('shift.closed', {
      shift,
      counted: map,
      countedTotal,
      expected,
      reason: 'Receh dipakai kembalian',
    });
  assert.deepEqual(await push([close('1', counted)]), ['rejected']);
  const coins = { ...counted, 1000: String(rest / 1000) };
  assert.deepEqual(await push([close(expected, coins)]), ['accepted']);
  const { data: after } = await call('identity/cashier/sales', undefined, session, 200, header);
  assert.equal(after.shift, null);
  const { data: day } = await call(
    `sales/${owner.active.outlets[0]}?date=${today}`,
    undefined,
    owner,
  );
  const row = day.shifts.find((s) => s.id === shift);
  assert.equal(row.expected, expected);
  assert.equal(row.closeReason, 'Receh dipakai kembalian');
  assert.equal(day.orders.filter((o) => o.receipt === receipt).length, 1);
  // Temuan review: stok kurang, tarif dari perangkat, push bersamaan dan penutupan setelah retry.
  const shift2 = randomUUID();
  const open2 = event('shift.opened', {
    shift: shift2,
    openedAt: new Date().toISOString(),
    openingCash: '0',
  });
  assert.deepEqual(await push([open2]), ['accepted']);
  let n = 1;
  const saleOf = (quantity, price, rates = {}) => {
    const line = {
      id: randomUUID(),
      variant: pcs.variantId,
      unit: pcs.unitId,
      factor: '1',
      quantity,
      price,
      discount: { kind: 'amount', value: '0' },
    };
    const input = {
      lines: [{ id: line.id, price, quantity, discount: line.discount }],
      discount: { kind: 'amount', value: '0' },
      serviceRate: '0',
      taxRate: '0',
      taxIncluded: false,
      ...rates,
    };
    const t = calculateCart(input);
    n += 1;
    const payload = {
      id: randomUUID(),
      shift: shift2,
      receipt: receipt.replace(/0001$/, String(n).padStart(4, '0')),
      cashier: state.cashier,
      lines: [line],
      discount: input.discount,
      serviceRate: input.serviceRate,
      taxRate: input.taxRate,
      taxIncluded: input.taxIncluded,
      totals: t,
      payment: { tendered: t.total, change: '0' },
    };
    return event('sales.order.completed', payload, { dependsOn: [open2.eventId] });
  };
  const flagsOf = async (id) =>
    app.get(DATA_SOURCE).transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      return (await tx.query('SELECT flags FROM sales.orders WHERE id=$1', [id]))[0]?.flags;
    });
  // Stok Toko kurang: tetap diposting, saldo minus satu, ditandai stock_short.
  const left = Number(await storeStock(pcs.variantId));
  const shortQty = String(left + 1);
  const shortPrice = (await offer('0000123', shortQty)).price;
  const short = saleOf(shortQty, shortPrice);
  assert.deepEqual(await push([short]), ['accepted']);
  assert.equal(Number(await storeStock(pcs.variantId)), -1);
  assert.deepEqual(await flagsOf(short.payload.id), ['stock_short']);
  const unit = (await offer('0000123', '1')).price;
  const control = saleOf('1', unit);
  assert.deepEqual(await push([control]), ['accepted']);
  assert.deepEqual(await flagsOf(control.payload.id), ['stock_short']);
  // Tarif pajak dari perangkat berbeda dari pengaturan outlet: ditandai untuk ditinjau.
  const taxed = saleOf('1', unit, { taxRate: '11' });
  assert.deepEqual(await push([taxed]), ['accepted']);
  assert.ok((await flagsOf(taxed.payload.id)).includes('price_review'));
  // Dua push bersamaan untuk event yang sama: satu diterima, satu duplikat.
  const twice = saleOf('1', unit);
  const both = await Promise.all([push([twice]), push([twice])]);
  assert.deepEqual(both.flat().sort(), ['accepted', 'duplicate']);
  // Event yang ditunda menghentikan batch sehingga tutup shift tidak mendahului penjualan.
  const waiting = { ...saleOf('1', unit), dependsOn: [randomUUID()] };
  const close2 = event('shift.closed', {
    shift: shift2,
    counted: {},
    countedTotal: '0',
    expected: '0',
  });
  assert.deepEqual(await push([waiting, close2]), ['retry', 'retry']);
  assert.equal(
    (await call('identity/cashier/sales', undefined, session, 200, header)).data.shift.id,
    shift2,
  );
  process.stdout.write('Shift, kas, penjualan, idempotensi, stok, jurnal dan tutup shift lulus.\n');
  const sell = async (quantity, price) => {
    const s = saleOf(quantity, price);
    assert.deepEqual(await push([s]), ['accepted']);
    return s;
  };
  return { push, event, offer, storeStock, sell, saleOf };
}
