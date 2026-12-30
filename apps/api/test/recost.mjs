import { randomUUID as uid } from 'node:crypto';
import assert from 'node:assert/strict';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
// Penerimaan mundur dan stok minus mengoreksi HPP penjualan, retur, serta hasil produksi (INV-05).
export async function recostTests(t) {
  const { call, app, owner, session, header, approve, helpers, outlet, date, unit } = t;
  const past = new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10);
  const buy = 'purchasing/' + outlet;
  const command = (c) => call('fnb/' + outlet, { id: uid(), ...c }, owner);
  const names = ['Tepung', 'Kue', 'Gula'];
  await call(
    'catalog/products',
    {
      reason: 'Uji koreksi HPP',
      products: names.map((name, n) => ({
        version: 0,
        name: name + ' koreksi',
        description: '',
        type: 'standard',
        category: null,
        tracked: true,
        ingredient: false,
        active: true,
        sellable: true,
        purchasable: true,
        variants: [
          {
            name: 'Reguler',
            sku: 'RC' + n,
            active: true,
            units: [{ factor: '1', unit, price: '20000', internal: '', supplier: [], rules: [] }],
          },
        ],
      })),
    },
    owner,
  );
  const stock = async (sku) =>
    (await call('inventory/' + outlet, undefined, owner)).data.items.find((x) => x.sku === sku);
  const [flour, cake, sugar] = await Promise.all(
    [0, 1, 2].map(async (n) => (await stock('RC' + n)).variant),
  );
  const move = (kind, variant, quantity, cost) =>
    call(
      'inventory',
      {
        outlet,
        actions: [
          { kind, variant, location: 'store', quantity, cost, requestId: uid(), reason: 'uji' },
        ],
      },
      owner,
    );
  const { data: desk } = await call('identity/cashier/sales', undefined, session, 200, header);
  const sell = async (variant, quantity) => {
    const base = helpers.saleOf(quantity, '20000');
    const payload = {
      ...base.payload,
      shift: desk.shift.id,
      lines: [{ ...base.payload.lines[0], variant, unit }],
    };
    const sale = helpers.event('sales.order.completed', payload);
    assert.deepEqual(await helpers.push([sale]), ['accepted']);
    return payload;
  };
  const books = async () =>
    (await call(`books/${outlet}?from=${date}&to=${date}`, undefined, owner)).data;
  const cost = (b, source) => Number(b.products.find((p) => p.source === source).cost);
  const supplier = uid();
  await call(
    buy,
    { type: 'supplier', id: supplier, supplier, name: 'Koreksi', code: 'KRK' },
    owner,
  );
  const receive = (variant, number, quantity, price, extra = {}, status = 201) =>
    call(
      buy,
      {
        type: 'direct',
        id: uid(),
        supplier,
        number,
        location: 'store',
        lines: [{ variant, unit, quantity, price }],
        ...extra,
      },
      owner,
      status,
    );

  await move('opening', flour, '100', '100');
  const batch = uid();
  await command({
    id: batch,
    type: 'batch',
    name: 'Kue',
    date,
    method: 'weight',
    inputs: [{ variant: flour, qty: 50, standard: 50 }],
    outputs: [{ variant: cake, target: 10, qty: 10, weight: 0, share: 0 }],
    weight: 0,
    waste: 0,
    location: 'store',
    overhead: 1000,
    loss: 0,
    note: '',
  });
  const sale = await sell(cake, '4');
  const line = sale.lines[0].id;
  const grant = await approve({
    code: 'K02',
    pin: '582031',
    action: 'refund',
    reference: sale.id,
    amount: sale.totals.total,
  });
  const { refund } = (
    await call(
      'identity/cashier/refund',
      {
        order: sale.id,
        lines: [{ item: line, quantity: '1', condition: 'resellable' }],
        reason: 'Uji koreksi',
        approval: grant.data.approval,
      },
      session,
      201,
      header,
    )
  ).data;
  const start = await books();
  assert.deepEqual([cost(start, line), cost(start, refund)], [2400, -600]);

  // Tanggal yang tidak sah ditolak sebelum ada yang tercatat.
  const tomorrow = new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10);
  await receive(flour, 'KRK-X', '1', '300', { received: tomorrow }, 422);
  await receive(flour, 'KRK-X', '1', '300', { received: past, type: 'invoice' }, 422);
  const locked = await receive(flour, 'KRK-X', '1', '300', { received: '2022-01-05' }, 422);
  assert.ok(JSON.stringify(locked.error).includes('terkunci'));
  assert.equal((await stock('RC0')).total, '50');

  // Bahan tiba kemarin: rata-rata 100 menjadi 200, lalu batch, penjualan dan returnya ikut.
  const { data } = await receive(flour, 'KRK-1', '100', '300', { received: past });
  assert.deepEqual(data.corrections, { count: 4, cogs: '1500' });
  const next = await books();
  assert.deepEqual([cost(next, line), cost(next, refund)], [4400, -1100]);
  assert.equal((await stock('RC0')).value, '30000');
  assert.equal((await stock('RC1')).value, '7700');
  const made = (await call('fnb/' + outlet, undefined, owner)).data.batches.find(
    (b) => b.id === batch,
  );
  assert.deepEqual([made.actual, made.cost, made.values], [[10000], 11000, [11000]]);
  const card = (await call(`inventory/${outlet}/${cake}`, undefined, owner)).data;
  assert.equal(card.find((m) => m.kind === 'sale').correction, '-2000');
  const day = (await call(`sales/${outlet}?date=${date}`, undefined, owner)).data;
  // Samakan skala desimal sebelum menjumlahkan agar urutan baris tidak mengubah selisih.
  const scale = Math.max(
    0,
    ...[...start.rows, ...next.rows].map((r) => r.amount.split('.')[1]?.length ?? 0),
  );
  const ledgerUnit = 10n ** BigInt(scale);
  const exact = (amount) => {
    const [whole, fraction = ''] = amount.split('.');
    return BigInt(whole + fraction.padEnd(scale, '0'));
  };
  const ledger = (b) =>
    b.rows
      .filter((r) => r.date === date && r.kind.startsWith('stock.'))
      .reduce(
        (n, r) => n + (r.debit === '5101' ? 1n : r.credit === '5101' ? -1n : 0n) * exact(r.amount),
        0n,
      );
  assert.equal(ledger(next) - ledger(start), 1500n * ledgerUnit);
  assert.ok(Math.abs(Number(day.summary.cost) - Number(ledger(next)) / Number(ledgerUnit)) <= 1);
  const fix = next.rows.find((r) => r.kind === 'stock.sale' && r.amount === '2000');
  assert.ok(fix.reference.startsWith('Koreksi HPP') && fix.order_id === sale.id);

  // Dijual saat kosong: HPP nol, lalu benar setelah barang diterima.
  const short = await sell(sugar, '2');
  const minus = async () => {
    const b = await books();
    return [cost(b, short.lines[0].id) || 0, b.blockers.some((x) => x.source === 'RC2')];
  };
  const missing = (await books()).products.find((p) => p.sku === 'RC2');
  assert.equal(Number(missing.cost), 0);
  assert.ok((await books()).blockers.some((x) => x.source === 'RC2'));
  const cover = (await receive(sugar, 'KRK-2', '10', '2000')).data;
  assert.deepEqual(cover.corrections, { count: 1, cogs: '4000' });
  assert.deepEqual(await minus(), [4000, false]);
  assert.equal((await stock('RC2')).value, '16000');

  const end = await books();
  assert.equal(end.current.difference, '0');
  assert.ok(!end.blockers.some((x) => x.reason === 'Nilai persediaan berbeda'));
  await app.get(DATA_SOURCE).transaction(async (db) => {
    await selectTenant(db, owner.active.id);
    const rows = await db.query(
      `SELECT a.variant_id FROM inventory.stock_assets a WHERE a.amount IS DISTINCT FROM
 (SELECT sum(m.amount) FROM inventory.valued_movements m WHERE m.warehouse_id=a.warehouse_id AND m.variant_id=a.variant_id)`,
    );
    assert.deepEqual(rows, []);
  });
  process.stdout.write('Koreksi HPP penerimaan mundur, stok minus, retur dan produksi lulus.\n');
}
