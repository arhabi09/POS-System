import { randomUUID as uid } from 'node:crypto';
import assert from 'node:assert/strict';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { recostTests } from './recost.mjs';
export async function kitchenTests(call, owner, session, header, approve, helpers, app) {
  const outlet = owner.active.outlets[0],
    route = 'fnb/' + outlet,
    desk = 'identity/cashier/fnb';
  const read = async () => (await call(route, undefined, owner)).data;
  const command = (c, status = 201) => call(route, { id: uid(), ...c }, owner, status);
  const send = (c, status = 201) => call(desk, { id: uid(), ...c }, session, status, header);
  const v = await read(),
    unit = v.menu[0].unit;
  const names = ['Kopi Susu', 'Biji kopi', 'Susu', 'Roti', 'Paket pagi', 'Sirup'];
  await call(
    'catalog/products',
    {
      reason: 'Uji F&B',
      products: names.map((name, n) => ({
        version: 0,
        name,
        description: '',
        type: n === 0 ? 'composite' : n === 4 ? 'bundle' : 'standard',
        category: null,
        tracked: n !== 0 && n !== 4,
        ingredient: false,
        active: true,
        sellable: true,
        purchasable: false,
        variants: [
          {
            name: 'Reguler',
            sku: 'FNB' + n,
            active: true,
            units: [{ factor: '1', unit, price: '25000', internal: '', supplier: [], rules: [] }],
          },
        ],
      })),
    },
    owner,
  );
  const get = (s, key) => s.menu.find((x) => x.sku === 'FNB' + key);
  const items = await read(),
    [coffee, beans, milk, bread, bundle, syrup] = names.map((_, n) => get(items, n).variant);
  const stock = (variant, quantity, cost) => ({
    kind: 'opening',
    variant,
    location: 'store',
    requestId: uid(),
    quantity,
    cost,
    reason: 'Uji F&B',
  });
  await call(
    'inventory',
    { outlet, actions: [stock(beans, '1800', '200'), stock(milk, '3000', '34')] },
    owner,
  );
  const date = v.date;
  const recipe = {
    type: 'recipe',
    variant: coffee,
    effective: '2020-01-01',
    mode: 'fresh',
    station: 'Bar',
    materials: [
      { variant: beans, qty: 18 },
      { variant: milk, qty: 150 },
    ],
    options: [
      {
        name: 'Extra shot',
        group: 'Tambahan',
        max: 2,
        required: false,
        price: 5000,
        changes: [{ variant: beans, qty: 9 }],
      },
    ],
  };
  await command(recipe);
  assert.equal(get(await read(), 0).capacity, 20);
  await command({
    ...recipe,
    variant: bundle,
    mode: 'bundle',
    materials: [
      { variant: coffee, qty: 1 },
      { variant: bread, qty: 1 },
    ],
    options: [],
    station: 'Dapur',
  });
  await command({ ...recipe, effective: date, materials: [{ variant: bundle, qty: 1 }] }, 422);
  await send(recipe, 403);
  const plan = uid();
  await command({
    ...recipe,
    id: plan,
    variant: bread,
    mode: 'batch',
    materials: [{ variant: beans, qty: 0.9 }],
    options: [],
  });
  const batch = {
    recipe: plan,
    type: 'batch',
    id: uid(),
    name: 'Roti',
    date,
    method: 'weight',
    inputs: [{ variant: beans, qty: 100, standard: 90 }],
    outputs: [{ variant: bread, target: 100, qty: 95, weight: 0, share: 0 }],
    weight: 0,
    waste: 0,
    location: 'store',
    overhead: 1000,
    loss: 100,
    note: 'Rusak',
  };
  await command({ ...batch, id: uid(), outputs: [{ ...batch.outputs[0], qty: 0 }] }, 422);
  await command(batch);
  await command(batch);
  const result = await read();
  assert.equal(get(result, 3).available, 95);
  assert.equal(result.batches[0].values[0], 20900);
  const multi = {
    ...batch,
    recipe: undefined,
    id: uid(),
    name: 'Potong',
    weight: 1000,
    inputs: [{ variant: beans, qty: 300, standard: 300 }],
    outputs: [
      { variant: syrup, qty: 100, target: 100, weight: 400, share: 0 },
      { variant: bread, qty: 10, target: 10, weight: 600, share: 0 },
    ],
    loss: 0,
    overhead: 0,
  };
  await command(multi);
  await command(multi);
  assert.equal(get(await read(), 5).available, 100);
  for (const number of ['A1', 'B1', 'C1'])
    await command({
      type: 'table',
      number,
      area: 'Indoor',
      seats: 4,
      status: 'Kosong',
      shape: 'Kotak',
      x: 0,
      y: 0,
    });
  const bill = uid(),
    other = uid();
  const line = { variant: coffee, qty: 2, options: ['Extra shot'], note: 'Tanpa es' };
  const open = {
    bill,
    id: uid(),
    version: 0,
    type: 'send',
    channel: 'Makan',
    table: 'A1',
    guests: 2,
    items: [line],
  };
  await send(open);
  await send(open);
  const current = async () => (await read()).bills.find((x) => x.id === bill);
  assert.equal(get(await read(), 0).capacity, 18);
  assert.equal((await current()).items[0].ingredients.find((i) => i.variant === beans).qty, 54);
  await send({ ...open, id: uid(), bill: other }, 422);
  await send({
    ...open,
    id: uid(),
    bill: other,
    table: 'B1',
    items: [{ ...line, qty: 1, variant: bundle, options: [] }],
  });
  await send({ type: 'move', bill, version: 1, table: 'C1' });
  await send({ type: 'merge', bill, version: 2, other, otherVersion: 1 });
  const merged = await current();
  assert.equal(new Set(merged.items.map((i) => i.ticket)).size, 2);
  const ids = merged.items.map((i) => i.id);
  await send(
    { type: 'split', method: 'items', bill, version: 3, groups: [[ids[0]], [ids[0]]] },
    422,
  );
  await send({ type: 'split', method: 'items', bill, version: 3, groups: ids.map((i) => [i]) });
  await send({
    type: 'split',
    method: 'amount',
    bill,
    version: 4,
    amounts: [10000, merged.total - 10000],
  });
  await send({ type: 'split', method: 'equal', bill, version: 5, count: 2 });
  const firstPay = { id: uid(), type: 'pay', bill, version: 6, part: 0, tendered: 100000 };
  await send(firstPay);
  assert.equal((await current()).status, 'open');
  // Tutup shift menunggu tagihan meja, lalu diterima tanpa kehilangan antrean.
  const { data: desktop } = await call('identity/cashier/sales', undefined, session, 200, header);
  const closing = helpers.event('shift.closed', {
    shift: desktop.shift.id,
    counted: { 1000: '1' },
    countedTotal: '1000',
    expected: '1000',
  });
  assert.deepEqual(await helpers.push([closing]), ['retry']);
  await send({ type: 'pay', bill, version: 7, part: 0, tendered: 100000 }, 422);
  const pay = { id: uid(), type: 'pay', bill, version: 7, part: 1, tendered: 100000 };
  await send(pay);
  await send(pay);
  const paid = await current();
  // Kedua bagian tagihan meja masuk laci dengan ID perintah bayar, sekali walau dikirim ulang.
  const { entries } = (
    await call('identity/cashier/shifts/' + desktop.shift.id, undefined, session, 200, header)
  ).data;
  assert.equal(entries.filter((e) => e.id === pay.id && e.kind === 'sale').length, 1);
  assert.equal(
    entries
      .filter((e) => e.id === pay.id || e.id === firstPay.id)
      .reduce((n, e) => n + Number(e.amount), 0),
    paid.total,
  );
  assert.equal(paid.status, 'paid');
  assert.equal(paid.items[0].cost, 21000);
  assert.equal(paid.items[1].cost, 9241.9048);
  const report = (
    await call('books/' + outlet + '?from=2020-01-01&to=2030-12-31', undefined, owner)
  ).data;
  assert.equal(
    Number(report.products.find((x) => x.sku === 'FNB4' && x.receipt === paid.receipt).cost),
    9241.9048,
  );
  assert.equal(report.rows.filter((x) => x.kind === 'stock.sale' && x.order_id === bill).length, 5);
  await call(desk.replace('fnb', 'sales'), undefined, session, 200, header);

  assert.equal(get(await read(), 1).available, 1328);
  assert.equal(get(await read(), 3).available, 104);
  const waste = uid();
  await send({ ...open, bill: waste, id: uid() });
  // Jenis usaha: F&B tidak dapat dimatikan selama ada tagihan terbuka, dan datanya tetap tersimpan.
  const type = (businessType, status = 201) =>
    call('workspace/profile', { name: owner.active.name, businessType }, owner, status);
  const fnb = async () =>
    (await call('identity/cashier/sales', undefined, session, 200, header)).data.fnb;
  await type('retail', 409);
  await type('salon', 400);
  // Usaha retail lama yang masih punya tagihan terbuka tetap melihat meja di kasir.
  const force = (value) =>
    app.get(DATA_SOURCE).transaction(async (db) => {
      await selectTenant(db, owner.active.id);
      await db.query('UPDATE core.tenants SET business_type=$1 WHERE id=$2', [
        value,
        owner.active.id,
      ]);
    });
  await force('retail');
  assert.equal(await fnb(), true);
  await force('hybrid');
  const visible = (await call(desk, undefined, session, 200, header)).data;
  assert.ok(visible.menu.every((x) => x.cost === undefined));
  const item = visible.bills.find((x) => x.id === waste).items[0];
  await send({ type: 'ticket', bill: waste, version: 1, ticket: item.ticket, status: 'Disiapkan' });
  await send({
    ...open,
    id: uid(),
    bill: waste,
    version: 2,
    items: [{ ...line, qty: 1, options: [] }],
  });
  const extended = (await read()).bills.find((x) => x.id === waste);
  assert.equal(extended.items[0].ticket, item.ticket);
  assert.notEqual(extended.items[1].ticket, item.ticket);
  await send({ type: 'cancel', bill: waste, version: 3, wasted: [item.id], reason: 'Terbuang' });
  assert.equal(get(await read(), 1).available, 1274);
  const before = await read();
  assert.equal(await fnb(), true);
  assert.equal((await type('retail')).data.active.business_type, 'retail');
  assert.equal(await fnb(), false);
  // Mengubah nama saja tidak mengubah jenis usaha.
  const named = await call('workspace/profile', { name: owner.active.name }, owner);
  assert.equal(named.data.active.business_type, 'retail');
  assert.equal((await type('hybrid')).data.active.business_type, 'hybrid');
  assert.equal(await fnb(), true);
  const after = await read();
  for (const key of ['recipes', 'tables', 'bills', 'menu'])
    assert.deepEqual(after[key], before[key], key);
  await refundTests({
    call,
    owner,
    session,
    header,
    approve,
    read,
    get,
    outlet,
    date,
    bread,
    paid,
  });
  await recostTests({
    call,
    app,
    owner,
    session,
    header,
    approve,
    helpers,
    outlet,
    date,
    unit,
  });
  assert.deepEqual(await helpers.push([closing]), ['accepted']);
  process.stdout.write(
    'Resep, kapasitas, produksi, meja, tiket, pisah tagihan, HPP dan limbah lulus.\n',
  );
}

// Retur racikan dan paket: bahan kembali hanya bila makanan belum dibuat, HPP mengikuti mutasi retur.
async function refundTests(t) {
  const { call, owner, session, header, approve, read, get, outlet, date, bread, paid } = t;
  const [coffee, bundle] = paid.items;
  const lookup = async () =>
    (await call('identity/cashier/receipts/' + paid.receipt, undefined, session, 200, header)).data;
  const flags = Object.fromEntries((await lookup()).items.map((i) => [i.id, i.prepared]));
  assert.deepEqual(flags, { [coffee.id]: true, [bundle.id]: false });
  const refund = async (item, condition, quantity = '1') => {
    const { data } = await approve({
      code: 'K02',
      pin: '582031',
      action: 'refund',
      reference: paid.id,
      amount: String(paid.total),
    });
    const body = {
      order: paid.id,
      lines: [{ item, quantity, condition }],
      reason: 'Uji retur F&B',
      approval: data.approval,
    };
    return (await call('identity/cashier/refund', body, session, 201, header)).data.refund;
  };
  const state = async () => {
    const menu = await read();
    const books = (await call(`books/${outlet}?from=${date}&to=${date}`, undefined, owner)).data;
    const day = (await call(`sales/${outlet}?date=${date}`, undefined, owner)).data;
    const filter = { outlet, from: date, to: date, page: 'summary' };
    const report = (await call('reports', { type: 'run', filter }, owner)).data;
    const shelf = (
      await call('identity/cashier/inventory', { variant: bread }, session, 201, header)
    ).data.items[0].store;
    return {
      beans: get(menu, 1).available,
      milk: get(menu, 2).available,
      bread: Number(shelf.physical),
      broken: Number(shelf.damaged),
      books,
      ledger: books.rows
        // Koreksi harga faktur atas barang terjual tidak melekat pada satu produk.
        .filter((r) => r.date === date && r.kind.startsWith('stock.'))
        .reduce(
          (n, r) => n + (r.debit === '5101' ? 1 : r.credit === '5101' ? -1 : 0) * Number(r.amount),
          0,
        ),
      home: Number(day.summary.cost),
      report,
    };
  };
  const near = (a, b, text) => assert.ok(Math.abs(a - b) <= 1, `${text}: ${a} ≠ ${b}`);
  const agree = (s) => {
    const products = s.books.products.reduce((n, p) => n + Number(p.cost), 0);
    near(products, s.ledger, 'HPP per produk');
    near(s.home, s.ledger, 'HPP beranda');
  };
  const start = await state();
  agree(start);
  const cost = (s, id) => Number(s.books.products.find((p) => p.source === id).cost);

  const eaten = await refund(coffee.id, 'consumed');
  const one = await state();
  assert.deepEqual([one.beans, one.milk], [start.beans, start.milk]);
  assert.equal(cost(one, eaten), 0);
  near(one.ledger, start.ledger, 'HPP makanan dikonsumsi tetap');

  const unmade = await refund(coffee.id, 'resellable');
  const two = await state();
  assert.deepEqual([two.beans, two.milk], [one.beans + 27, one.milk + 150]);
  assert.equal(cost(two, unmade), -10500);

  const broken = await refund(bundle.id, 'damaged');
  const three = await state();
  assert.deepEqual([three.beans, three.milk], [two.beans, two.milk]);
  assert.deepEqual([three.bread, three.broken], [two.bread + 1, two.broken + 1]);
  const loaf = -cost(three, broken);
  assert.ok(loaf > 0 && loaf < 1000);
  near(three.ledger, start.ledger - 10500 - loaf, 'HPP buku besar');
  agree(three);
  // Laporan analitik memakai HPP retur yang sama.
  const stat = (s, name) =>
    Number(
      s.report.stats
        .find((x) => x[0] === name)[1]
        .replace(/[^0-9,-]/g, '')
        .replace(',', '.'),
    );
  const total = (s) => stat(s, 'Penjualan bersih') - stat(s, 'Laba kotor');
  near(total(three), three.ledger, 'HPP laporan');
}
