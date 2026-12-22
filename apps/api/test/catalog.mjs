import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { markVariantUsed } from '@pos/backend-catalog';
import assert from 'node:assert/strict';
export async function catalogTests(call, owner, clerk, app, otherTenant) {
  const master = (body, status) => call('catalog/master', body, owner, status);
  await master({ name: 'Minuman', parent: null });
  const {
    data: { categories },
  } = await master({ name: 'Air', parent: null });
  const [child, parent] = categories;
  await master({ ...child, parent: parent.id });
  await master({ ...parent, parent: child.id }, 409);
  await master({ name: 'Piece', code: 'PCS' });
  const {
    data: { units },
  } = await master({ name: 'Dus', code: 'DUS' });
  const [box, pcs] = units;
  const pack = {
    factor: '1',
    unit: pcs.id,
    price: '20000',
    internal: '',
    supplier: ['0000123'],
    rules: [{ min: '10', price: '18000', outlet: null, group: 'all', start: null, end: null }],
  };
  const v = {
    name: 'Default',
    sku: 'air01',
    active: true,
    units: [
      pack,
      { ...pack, unit: box.id, factor: '12', price: '200000', supplier: ['0099'], rules: [] },
    ],
  };
  const product = {
    version: 0,
    name: 'Mineral',
    description: '',
    type: 'standard',
    category: child.id,
    tracked: true,
    ingredient: false,
    active: true,
    sellable: true,
    purchasable: true,
    variants: [v],
  };
  const write = (p, status, actor = owner) =>
    call('catalog/products', { products: [p], reason: 'tes' }, actor, status);
  await write(product, 403, clerk);
  await write(product);
  await write(product, 409);
  await write({ ...product, variants: [{ ...v, sku: 'new' }] }, 409);
  await write({ ...product, variants: [{ ...v, units: [{ ...pack, factor: '0' }] }] }, 400);
  const list = async () => (await call('catalog', undefined, owner)).data.products;
  const result = await list();
  assert.equal(result.length, 1);
  const item = result[0];
  const variant = item.variants[0];
  assert.equal(variant.sku, 'AIR01');
  assert.ok(variant.units[0].internal);
  const lookup = async (query, quantity = '1') =>
    (await call('catalog/quote', { query, quantity }, clerk)).data[0];
  assert.equal((await lookup('0099', '2')).baseQuantity, '24');
  assert.equal((await lookup('0000123', '10')).total, '180000');
  assert.equal((await lookup(variant.units[0].internal, '9')).total, '180000');
  assert.equal((await lookup('Minera')).price, '20000');
  variant.units[0].price = '21000';
  await write(item);
  await write(item, 409);
  const { data: history } = await call('catalog/history/' + item.id, undefined, owner);
  assert.equal(history.length, 3);
  assert.equal(history[0].previous.price, '20000');
  const edited = (await list())[0];
  const db = app.get(DATA_SOURCE);
  // Fail the audit trigger by reserving the history source in this transaction.
  await assert.rejects(
    db.transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      const [row] = await tx.query(
        "SELECT * FROM pricing.product_price_histories WHERE variant_id=$1 AND current_price->>'price'='21000'",
        [variant.id],
      );
      await tx.query(
        'UPDATE pricing.product_prices SET price=999 WHERE variant_id=$1 AND unit_id=$2',
        [variant.id, row.unit_id],
      );
      const [{ source }] = await tx.query(
        "INSERT INTO audit.activity(tenant_id,actor,device,action,source,detail,reason) VALUES($1,$2,'Test','Harga',uuidv7(),'test','collision') RETURNING source",
        [owner.active.id, owner.active.mid],
      );
      await tx.query(
        'INSERT INTO pricing.product_price_histories(tenant_id,id,variant_id,unit_id,previous,current_price,changed_by,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
        [
          owner.active.id,
          source,
          variant.id,
          row.unit_id,
          row.current_price,
          { price: '999' },
          row.changed_by,
          'rollback',
        ],
      );
    }),
    { code: '23505' },
  );
  assert.equal((await lookup('0000123')).price, '21000');
  await db.transaction(async (tx) => {
    await selectTenant(tx, owner.active.id);
    await markVariantUsed(tx, variant.id);
    await selectTenant(tx, otherTenant);
    assert.deepEqual(await tx.query('SELECT id FROM catalog.products'), []);
    assert.deepEqual(await tx.query('SELECT id FROM pricing.product_price_histories'), []);
  });
  await write({ ...edited, type: 'manufactured' }, 409);
  await write(
    { ...edited, variants: [{ ...variant, units: [{ ...variant.units[1], factor: '1' }] }] },
    409,
  );
  await master({ ...pcs, code: 'ITEM' }, 409);
  await call(
    'catalog/products',
    { products: Array.from({ length: 500 }, () => product), reason: 'kuota' },
    owner,
    409,
  );
  await write({ ...edited, active: false });
  assert.equal(await lookup('0000123'), undefined);
  await write({ ...edited, version: edited.version + 1, active: true });
  const multi = {
    ...product,
    name: 'Kaos',
    variants: Array.from({ length: 6 }, (_, i) => ({
      ...v,
      sku: '',
      name: String(i),
      units: [{ ...pack, supplier: [] }],
    })),
  };
  await write(multi);
  const after = await list();
  assert.equal(after.length, 2);
  assert.equal(new Set(after[0].variants.map((x) => x.sku)).size, 6);
  process.stdout.write('Katalog, konversi, barcode, histori dan harga grosir lulus.\n');
  return async () => {
    const initial = {
      products: [
        {
          ...product,
          name: 'Awal',
          variants: [{ ...v, sku: 'INIT8', units: [{ ...pack, supplier: [] }] }],
        },
      ],
      reason: 'Impor Excel',
      opening: {
        outlet: owner.active.outlets[0],
        lines: [{ sku: 'INIT8', location: 'warehouse', quantity: '5', cost: '9500' }],
      },
    };
    await call(
      'catalog/products',
      {
        ...initial,
        opening: {
          ...initial.opening,
          lines: [...initial.opening.lines, ...initial.opening.lines],
        },
      },
      owner,
      422,
    );
    await call('catalog/products', initial, owner);
    await call('catalog/products', initial, owner, 409);
    await db.transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      assert.deepEqual(
        await tx.query(
          "SELECT sum(delta)::int qty,sum(amount)::int amount FROM inventory.stock_movements m JOIN catalog.product_variants v ON v.id=m.variant_id WHERE v.sku='INIT8'",
        ),
        [{ qty: 5, amount: 47500 }],
      );
    });
  };
}
