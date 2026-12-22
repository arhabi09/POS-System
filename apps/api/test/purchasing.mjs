import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
export async function purchaseTests(call, owner, clerk, app, other) {
  const outlet = owner.active.outlets[0],
    url = 'purchasing/' + outlet;
  const get = async () => (await call(url, undefined, owner)).data;
  const supplier = uuid();
  const cmd = (type, values = {}) => ({ type, id: uuid(), supplier, ...values });
  const post = async (c, status = 201) => call(url, c, owner, status);
  await call(url, undefined, clerk, 403);
  await call('purchasing/' + other, undefined, owner, 403);
  const { units, categories } = (await call('catalog', undefined, owner)).data;
  const unit = units.find((u) => u.code === 'PCS').id;
  const product = {
    version: 0,
    name: 'Z Uji Pembelian',
    description: '',
    type: 'standard',
    category: categories[0].id,
    tracked: true,
    ingredient: false,
    active: true,
    sellable: true,
    purchasable: true,
    variants: ['ZTEST1', 'ZTEST2', 'ZTEST3'].map((sku) => ({
      name: sku,
      sku,
      active: true,
      units: [{ factor: '1', unit, price: '18000', supplier: [], internal: '', rules: [] }],
    })),
  };
  await call('catalog/products', { products: [product], reason: 'uji pembelian' }, owner);
  const options = (await get()).catalog.filter((r) => r.sku.startsWith('ZTEST'));
  const variant = options.find((x) => x.sku === 'ZTEST1').variant,
    second = options.find((x) => x.sku === 'ZTEST2').variant,
    third = options.find((x) => x.sku === 'ZTEST3').variant;
  const stock = async () =>
    (await call('inventory/' + outlet, undefined, owner)).data.items.find(
      (x) => x.variant === variant,
    );
  const move = async (kind, quantity, extra = {}) =>
    call(
      'inventory',
      {
        outlet,
        actions: [
          {
            kind,
            variant,
            location: 'store',
            quantity,
            requestId: uuid(),
            reason: 'awal',
            ...extra,
          },
        ],
      },
      owner,
    );
  await move('opening', '10', { cost: '10000' });
  await post(cmd('supplier', { name: 'Pemasok A', code: 'A', terms: 30 }));
  const doc = (type, number, quantity, price = '12000', extra = {}) =>
    cmd(type, { number, location: 'store', lines: [{ variant, unit, quantity, price }], ...extra });
  const a = doc('direct', 'INV-A', '10', '12000', { freight: '20000', delivery: 'SJ-1' });
  await Promise.all([post(a), post(a)]);
  await post({ ...a, id: uuid(), number: 'inv-a', delivery: 'SJ-2' }, 409);
  await post({ ...a, id: uuid(), number: 'INV-Z' }, 422);
  assert.equal((await stock()).value, '240000');
  assert.equal((await stock()).average, '12000');
  assert.equal((await get()).invoices[0].balance, '140000');
  await move('out', '5');
  assert.equal((await stock()).value, '180000');
  const b = doc('invoice', 'INV-B', '100', '12000');
  await post(b);
  const item = async (source, side) =>
    (await get()).items.find((i) => i.source === source && i.side === side);
  const invoice = (await item(b.id, 'invoice')).id;
  const receive = (number, quantity) =>
    doc('receipt', number, quantity, '12000', {
      lines: [{ variant, unit, quantity, price: '12000', link: invoice }],
    });
  await post(receive('R60', '60'));
  assert.equal((await item(b.id, 'invoice')).remaining, '40');
  await post(receive('R41', '41'), 422);
  assert.equal((await stock()).total, '75');
  await post(receive('R40', '40'));
  assert.equal((await stock()).total, '115');
  const r = doc('receipt', 'R-3', '10', '10000');
  await post(r);
  const receipt = (await item(r.id, 'receipt')).id;
  for (const n of ['3', '7']) {
    const inv = doc('invoice', 'B-' + n, n, '12000');
    await post(inv);
    const match = cmd('match', {
      invoice: (await item(inv.id, 'invoice')).id,
      receipt,
      quantity: n,
    });
    await post(match);
    await post(match);
  }
  assert.equal((await item(r.id, 'receipt')).remaining, '0');
  assert.equal((await stock()).value, '1500000');
  const advance = cmd('advance', { amount: '60000', method: 'bank', reference: 'DP' });
  await post(advance);
  const pay = cmd('pay', {
    reference: 'P1',
    method: 'deposit',
    items: [
      { invoice: a.id, amount: '40000' },
      { invoice: b.id, amount: '20000' },
    ],
  });
  await post(pay);
  await post(pay);
  await post({ ...pay, id: uuid(), reference: 'P2' }, 422);
  const ret = cmd('return', {
    receipt,
    quantity: '2',
    reason: 'kemasan rusak',
    shipment: 'K-01',
    outcome: 'credit',
  });
  await post(ret);
  await post(ret);
  await post({ ...ret, id: uuid(), quantity: '9' }, 422);
  const credit = cmd('pay', {
    method: 'credit',
    reference: 'C1',
    items: [{ invoice: a.id, amount: '24000' }],
  });
  await post(credit);
  await post({ ...credit, id: uuid(), reference: 'C2' }, 422);
  assert.equal((await get()).invoices.find((i) => i.id === a.id).balance, '76000');
  const exchange = {
    ...ret,
    id: uuid(),
    outcome: 'exchange',
    replacement: second,
    expected: '1',
    shipment: 'K-02',
  };
  await post(exchange);
  const replacement = cmd('replacement', {
    source: exchange.id,
    location: 'warehouse',
    delivery: 'X1',
  });
  await post(replacement);
  await post({ ...replacement, id: uuid(), delivery: 'X2' }, 422);
  await post({ ...ret, id: uuid(), shipment: 'K-03', outcome: 'refund', method: 'bank' });
  const high = doc('direct', 'HIGH', '1', '13320', { pay: 'bank' });
  const quote = (await call(url + '/preview', high, owner)).data;
  assert.equal(quote.comparison[0].warning, true);
  assert.equal(quote.approval, false);
  await post(high, 422);
  await post({ ...high, ack: quote.ack });
  await post({ type: 'policy', id: uuid(), rise: 10, threshold: '10000' });
  const normal = (await call(url + '/preview', doc('invoice', 'NEXT', '1', '13320'), owner)).data;
  assert.ok(normal.approval && !normal.comparison[0].warning);
  const part = doc('direct', 'PART', '100', '12000', {
    lines: [
      {
        variant,
        unit,
        price: '12000',
        quantity: '100',
        received: '60',
        damaged: '2',
        rejected: '3',
      },
    ],
  });
  const start = Number((await stock()).total);
  await post(part);
  const open = await item(part.id, 'invoice');
  assert.equal(open.remaining, '40');
  assert.equal(Number((await stock()).total), start + 60);
  await post(
    doc('receipt', 'PART-40', '40', '12000', {
      lines: [{ variant, unit, quantity: '40', price: '12000', link: open.id }],
    }),
  );
  assert.equal(Number((await stock()).total), start + 100);
  await post(
    cmd('return', {
      receipt: (await item(part.id, 'receipt')).id,
      quantity: '2',
      damaged: true,
      reason: 'rusak',
      shipment: 'RTR-3',
      outcome: 'deduct',
      invoice: part.id,
    }),
  );
  assert.equal((await get()).invoices.find((x) => x.id === part.id).balance, '1176000');
  // Half the provisional receipt has already left stock at invoice time.
  const provisional = doc('receipt', 'SJ-LATE', '60', '10000', {
    lines: [{ variant: third, unit, quantity: '60', price: '10000' }],
  });
  await post(provisional);
  await move('out', '30', { variant: third });
  const original = (await item(provisional.id, 'receipt')).id;
  const late = doc('invoice', 'LATE', '60', '12000', {
    lines: [{ variant: third, unit, quantity: '60', price: '12000', link: original }],
  });
  await post(late);
  assert.equal(Number((await get()).matches.find((m) => m.receipt === original).adjustment), 60000);
  await call(
    'inventory',
    {
      outlet,
      actions: [
        {
          kind: 'rules',
          variant: third,
          location: 'store',
          requestId: uuid(),
          minimum: '30',
          target: '150',
          rack: 'A',
          bin: '01',
        },
      ],
    },
    owner,
  );
  await post(
    doc('invoice', 'INCOMING', '40', '12000', {
      lines: [{ variant: third, unit, quantity: '40', price: '12000' }],
    }),
  );
  const proposal = (await get()).catalog.find((x) => x.variant === third);
  assert.deepEqual(
    [proposal.available, proposal.incoming, proposal.suggestion],
    ['30', '40', '80'],
  );
  const card = (await call('inventory/' + outlet + '/' + third, undefined, owner)).data;
  assert.ok(card.find((x) => x.kind === 'purchase_cost').journal);
  const before = await stock();
  await post(cmd('draft', { variant, quantity: '80' }));
  assert.deepEqual(await stock(), before);
  await app.get(DATA_SOURCE).transaction(async (db) => {
    await selectTenant(db, owner.active.id);
    const [row] = await db.query(
      "SELECT sum(j.amount) FILTER(WHERE j.debit='1104')::int asset,sum(j.amount) FILTER(WHERE j.credit='2101')::int debt FROM purchasing.operations o JOIN accounting.event_journals j ON j.source=o.journal_id AND j.tenant_id=o.tenant_id WHERE o.id=$1",
      [a.id],
    );
    assert.deepEqual(row, { asset: 140000, debt: 140000 });
  });
  process.stdout.write(
    'Pembelian, HPP, penerimaan parsial, retur, harga, deposit, nota kredit dan jurnal lulus.\n',
  );
}
