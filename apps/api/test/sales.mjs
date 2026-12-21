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
  const promoPath = 'sales/' + owner.active.outlets[0] + '/promotions';
  const rule = {
    variant: pcs.variantId,
    unit: pcs.unitId,
    buy: '2',
    free: '1',
    start: today,
    end: today,
    enabled: true,
    allowLineDiscount: false,
    allowOrderDiscount: false,
  };
  const [promo] = (await call(promoPath, rule, owner)).data;
  const snapshot = (await call('identity/cashier/sales', undefined, session, 200, header)).data;
  assert.equal(snapshot.promotions[0].id, promo.id);
  const promoPrice = (await offer('0000123', '3')).price;
  const basket = saleOf('3', promoPrice).payload;
  const [product] = basket.lines;
  const promoTotals = calculateCart({
    ...basket,
    lines: [{ ...product, discount: { kind: 'amount', value: promoPrice } }],
  });
  const promoOrder = {
    ...basket,
    lines: [{ ...product, promotion: promo.id }],
    totals: promoTotals,
    payment: { tendered: promoTotals.total, change: '0' },
  };
  assert.equal(Number(promoTotals.total), 2 * Number(promoPrice));
  assert.deepEqual(await push([event('sales.order.completed', promoOrder)]), ['accepted']);
  assert.ok(!(await flagsOf(basket.id)).includes('price_review'));
  const badPromo = { ...promoOrder, id: randomUUID(), discount: { kind: 'amount', value: '50' } };
  assert.deepEqual(await push([event('sales.order.completed', badPromo)]), ['rejected']);
  await call(promoPath, { ...rule, enabled: false }, owner);
  const beforeAdvance = Number(await storeStock(pcs.variantId));
  const service = {
    name: 'Jasa insidental',
    version: 0,
    description: '',
    category: null,
    type: 'service',
    tracked: false,
    sellable: true,
    purchasable: false,
    ingredient: false,
    active: true,
    variants: [
      {
        name: 'Default',
        sku: 'INCIDENTAL',
        active: true,
        units: [
          { unit: pcs.unitId, factor: '1', price: '5000', internal: '', supplier: [], rules: [] },
        ],
      },
    ],
  };
  await call('catalog/products', { products: [service], reason: 'Uji jasa' }, owner);
  const variant = (await call('catalog', undefined, owner)).data.products.find(
    (p) => p.name === service.name,
  ).variants[0].id;
  function custom() {
    const sale = saleOf('1', '7500').payload;
    sale.lines[0].variant = variant;
    sale.lines[0].incidental = 'Ongkos pemasangan';
    return event('sales.order.completed', sale);
  }
  assert.deepEqual(await push([custom()]), ['rejected']);
  const grant = {
    id: state.cashier,
    roles: ['Kasir'],
    outlets: [owner.active.outlets[0]],
    allowed: ['sales.incidental'],
    denied: [],
    status: 'active',
  };
  await call('team/access', grant, owner);
  const options = async () =>
    (await call('identity/cashier/checkout', undefined, session, 200, header)).data;
  assert.equal((await options()).services[0].variant, variant);
  const special = custom();
  assert.deepEqual(await push([special]), ['accepted']);
  await app.get(DATA_SOURCE).transaction(async (db) => {
    await selectTenant(db, owner.active.id);
    assert.equal(
      (
        await db.query('SELECT id FROM inventory.stock_movements WHERE id=$1', [
          special.payload.lines[0].id,
        ])
      ).length,
      0,
    );
  });
  await call('team/access', { ...grant, allowed: [] }, owner);
  const checkout = async (body) =>
    (await call('identity/cashier/checkout', body, session, 201, header)).data;
  const dayReport = async () =>
    (await call('sales/' + owner.active.outlets[0] + '?date=' + today, undefined, owner)).data;
  const upfront = saleOf('2', (await offer('0000123', '2')).price);
  const initial = Number((await dayReport()).summary.revenue);
  await checkout({ type: 'prepay', sale: upfront });
  assert.equal(Number((await dayReport()).summary.revenue), initial);
  assert.equal(Number(await storeStock(pcs.variantId)), beforeAdvance);
  for (let part = 1; part <= 2; part++) {
    const delivery = {
      type: 'deliver',
      order: upfront.payload.id,
      delivery: {
        id: randomUUID(),
        lineId: upfront.payload.lines[0].id,
        quantity: '1',
        locationId: 'store',
      },
    };
    assert.equal((await options()).deliveries[0].remaining, String(3 - part));
    await checkout(delivery);
    await checkout(delivery);
    assert.equal(
      Number((await dayReport()).summary.revenue),
      initial + (Number(upfront.payload.totals.total) * part) / 2,
    );
    assert.equal(Number(await storeStock(pcs.variantId)), beforeAdvance - part);
  }
  assert.equal((await options()).deliveries.length, 0);
  await call('team/access', { ...grant, allowed: ['sales.incentive'] }, owner);
  const policyUrl = 'sales/' + owner.active.outlets[0] + '/incentive-policy';
  assert.equal((await call(policyUrl, undefined, owner)).data.enabled, false);
  for (const method of ['cash', 'bank']) {
    await call(
      policyUrl,
      {
        enabled: true,
        requireSupervisor: false,
        ...(method === 'cash' ? { limit: '2000', percent: '10' } : {}),
      },
      owner,
    );
    const proofId = randomUUID();
    await app.get(DATA_SOURCE).transaction(async (db) => {
      await selectTenant(db, owner.active.id);
      await db.query(
        "INSERT INTO file_storage.files(tenant_id,id,owner_id,module,content_type,size,checksum,object_key,status) VALUES($1,$2,$3,'payment','image/png',10,'fixture',$4,'ready')",
        [owner.active.id, proofId, state.cashier, proofId],
      );
    });
    const body = {
      type: 'incentive',
      sale: saleOf('1', (await offer('0000123', '1')).price),
      organization: false,
      payout: {
        method,
        id: randomUUID(),
        amount: '1000',
        recipient: 'Penerima',
        reason: 'Uji',
        proofId,
      },
    };
    if (method === 'cash')
      await call(
        'identity/cashier/checkout',
        { ...body, payout: { ...body.payout, amount: '3000' } },
        session,
        422,
        header,
      );
    await checkout(body);
    await checkout(body);
    await app.get(DATA_SOURCE).transaction(async (db) => {
      await selectTenant(db, owner.active.id);
      const [entry] = await db.query(
        'SELECT debit,credit,amount::int value FROM accounting.event_journals WHERE source=$1',
        [body.payout.id],
      );
      assert.deepEqual(entry, {
        debit: '6102',
        credit: method === 'cash' ? '1101' : '1102',
        value: 1000,
      });
      assert.equal(
        (
          await db.query('SELECT id FROM cash_management.drawer_movements WHERE id=$1', [
            body.payout.id,
          ])
        ).length,
        method === 'cash' ? 1 : 0,
      );
    });
  }
  await call('team/access', { ...grant, allowed: [] }, owner);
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
  return { push, event, offer, storeStock, sell, saleOf, grant, serviceVariant: variant };
}
