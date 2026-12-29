import { randomUUID as uuid } from 'node:crypto';
import assert from 'node:assert/strict';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';

// Barang masuk dari kasir: izin khusus, pembukuan yang sama dengan dashboard dan kas laci.
export async function receivingTests({ call, owner, clerk, header, access, app, mid, did, code }) {
  const outlet = owner.active.outlets[0];
  const url = 'identity/cashier/purchasing';
  const get = async () => (await call(url, undefined, clerk, 200, header)).data;
  const post = async (body, status = 201, path = url) =>
    (await call(path, body, clerk, status, header)).data;
  const sql = async (query, ...args) =>
    app.get(DATA_SOURCE).transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      return tx.query(query, args);
    });

  // Izin pembelian biasa tidak membuka jalur kasir. Hanya izin khusus yang berlaku.
  await access(['purchasing.create', 'purchasing.receive', 'suppliers.read']);
  await call(url, undefined, clerk, 403, header);
  await access(['purchasing.terminal']);
  // Izin khusus tidak membuka harga modal di layar stok kasir.
  const form = await get();
  const unit = form.units.find((u) => u.barcodes.includes(code));
  assert.equal(unit.factor, '1');
  const peek = async () =>
    (await call('identity/cashier/inventory', { variant: unit.variant }, clerk, 201, header)).data
      .items[0];
  assert.equal((await peek()).average, undefined);

  const supplier = uuid();
  const added = {
    type: 'supplier',
    id: uuid(),
    supplier,
    name: 'Grosir HP',
    code: 'GHP',
    terms: 7,
  };
  await post(added);
  await post(added);
  await post({ ...added, id: uuid(), name: 'Diganti' }, 403);
  await post({ type: 'policy', id: uuid(), rise: 1, threshold: '0' }, 403);
  await post(
    { type: 'advance', id: uuid(), supplier, method: 'cash', amount: '1', reference: 'x' },
    403,
  );
  assert.ok((await get()).suppliers.some((s) => s.id === supplier && s.terms === 7));

  const doc = (number, quantity, price, extra = {}, line = {}) => ({
    type: 'direct',
    id: uuid(),
    supplier,
    number,
    location: 'store',
    lines: [{ variant: unit.variant, unit: unit.unit, quantity, price, ...line }],
    ...extra,
  });
  const first = doc('HP-1', '10', '5000', { freight: '10000' }, { bonus: '2', damaged: '1' });
  const quote = await post(first, 201, url + '/preview');
  assert.equal(quote.total, '60000');
  assert.equal(quote.lines[0].effective, '5000');
  // Ambang nominal dari dashboard berlaku juga di kasir. Yang ditolak tidak meninggalkan data.
  const rules = (threshold) =>
    call('purchasing/' + outlet, { type: 'policy', id: uuid(), rise: 10, threshold }, owner);
  await rules('60000');
  assert.equal((await post(first, 201, url + '/preview')).approval, true);
  await post(first, 403);
  assert.equal(
    (await get()).recent.some((r) => r.id === first.id),
    false,
  );
  await rules('0');
  await Promise.all([post(first), post(first)]);
  const stock = (await peek()).store;
  assert.equal(stock.physical, '12');
  assert.equal(stock.available, '11');
  await post({ ...first, id: uuid() }, 409);
  const book = (await call('purchasing/' + outlet, undefined, owner)).data;
  assert.equal(book.invoices.find((i) => i.number === 'HP-1').balance, '60000');
  assert.equal((await get()).recent[0].number, 'HP-1');

  // Barang susulan ditautkan ke sisa faktur.
  await post(doc('HP-2', '6', '5000', {}, { received: '4' }));
  const waiting = (await get()).waiting.find((w) => w.number === 'HP-2');
  assert.equal(waiting.remaining, '2');
  await post(doc('SJ-HP-2', '2', '5000', { type: 'receipt' }, { link: waiting.id }));
  assert.equal(
    (await get()).waiting.some((w) => w.number === 'HP-2'),
    false,
  );
  assert.equal((await peek()).store.physical, '18');

  // Kenaikan harga tetap hanya boleh dikonfirmasi pemilik.
  const pricey = doc('HP-3', '1', '9000');
  const risen = await post(pricey, 201, url + '/preview');
  assert.equal(risen.comparison[0].warning, true);
  await post({ ...pricey, ack: risen.ack }, 422);

  // Bayar pemasok butuh izin terpisah yang tidak dapat dimiliki Kasir.
  const cash = doc('HP-4', '2', '5000', { pay: 'cash' });
  await access(['purchasing.terminal', 'suppliers.pay']);
  await post(cash, 403);
  await access(['purchasing.terminal', 'suppliers.pay'], ['Kasir', 'Admin']);
  const [device] = await sql('SELECT register_id FROM identity.devices WHERE id=$1', did);
  const [open] = await sql(
    "SELECT id FROM sales.shifts WHERE register_id=$1 AND status='open'",
    device.register_id,
  );
  assert.equal(open, undefined);
  await post(cash, 422);
  const shift = uuid();
  await sql(
    `INSERT INTO sales.shifts(tenant_id,id,outlet_id,register_id,device_id,business_date,opened_by,opened_at,opening_cash)
 VALUES($1,$2,$3,$4,$5,current_date,$6,now(),0)`,
    owner.active.id,
    shift,
    outlet,
    device.register_id,
    did,
    mid,
  );
  await Promise.all([post(cash), post(cash)]);
  const drawer = await sql(
    'SELECT kind,trim_scale(amount)::text amount FROM cash_management.drawer_movements WHERE shift_id=$1',
    shift,
  );
  assert.deepEqual(drawer, [{ kind: 'out', amount: '10000' }]);
  const paid = (await call('purchasing/' + outlet, undefined, owner)).data;
  assert.equal(paid.invoices.find((i) => i.number === 'HP-4').balance, '0');
  await access([]);
  await call(url, undefined, clerk, 403, header);
}
