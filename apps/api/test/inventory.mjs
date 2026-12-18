import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
export async function inventoryTests(call, owner, clerk, app, other) {
  const outlet = owner.active.outlets[0];
  const url = 'inventory/' + outlet;
  const list = async (s = owner) => (await call(url, undefined, s)).data;
  const [item, second] = (await list()).items;
  const variant = item.variant;
  const read = async () => (await list()).items.find((i) => i.variant === variant);
  const command = (kind, quantity, extra = {}) => ({
    kind,
    quantity,
    requestId: randomUUID(),
    location: 'store',
    variant,
    reason: 'uji',
    ...extra,
  });
  const act = async (a, s = owner, status = 201) =>
    call('inventory', { outlet, actions: [a] }, s, status);
  const next = (kind, reference, location = 'store', quantity) => ({
    kind,
    reference,
    requestId: randomUUID(),
    location,
    variant,
    quantity,
  });
  await call('inventory/' + other, undefined, clerk, 403);
  const opening = command('opening', '5', { cost: '10000' });
  await act(opening, clerk, 403);
  await Promise.all([act(opening), act(opening)]);
  await act({ ...opening, quantity: '6' }, owner, 409);
  await act({ ...opening, requestId: randomUUID() }, owner, 422);
  await act(command('opening', '48', { cost: '10000', location: 'warehouse' }));
  await act({
    requestId: randomUUID(),
    kind: 'rules',
    minimum: '10',
    target: '30',
    rack: 'A',
    bin: '02',
    location: 'store',
    variant,
  });
  assert.equal((await read()).store.suggested, '25');
  const move = command('request', '5', { location: 'warehouse' });
  await act(move, clerk);
  assert.equal((await read()).store.suggested, '20');
  await act(next('send', move.requestId, 'warehouse'), clerk, 403);
  await act(next('send', move.requestId, 'warehouse'));
  const receive = next('receive', move.requestId, 'store', '3');
  await act(receive, clerk);
  await act(receive, clerk);
  const stock = await read();
  assert.equal(stock.store.physical, '8');
  assert.equal(stock.warehouse.physical, '43');
  assert.equal(stock.total, '53');
  assert.equal(stock.transit, '2');
  assert.equal(stock.value, '530000');
  assert.equal(stock.store.suggested, '20');
  assert.equal((await list(clerk)).items[0].value, undefined);
  await act(next('receive', move.requestId, 'store', '3'), clerk, 422);
  await act(next('receive', move.requestId, 'store', '2'), clerk);
  await act(command('in', '10', { cost: '10000' }));
  await act(command('out', '2'));
  const count = command('count', '17', { batch: randomUUID() });
  await act(count);
  await act(command('out', '1'));
  await act(next('approve', count.requestId), clerk, 403);
  await act(next('approve', count.requestId));
  assert.equal((await read()).store.physical, '16');
  assert.equal((await read()).warehouse.physical, '43');
  const card = (await call(url + '/' + variant, undefined, owner)).data;
  assert.equal(card[0].delta, '-1');
  assert.equal(card[0].journal, card[0].id);
  assert.equal((await call(url + '/' + variant, undefined, clerk)).data[0].value, undefined);
  await act(command('in', '84', { cost: '10000' }));
  const reserve = command('reserve', '20');
  await act(reserve);
  await act(command('damage', '5'));
  assert.equal((await read()).store.available, '75');
  await act(command('out', '76'), owner, 422);
  await act(next('cancel', reserve.requestId));
  assert.equal((await read()).store.available, '95');
  await act(command('restore', '5'));
  const race = await Promise.allSettled([
    act(command('reserve', '80')),
    act(command('reserve', '80'), clerk),
  ]);
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await read()).store.available, '20');
  const adjust = (kind, q, cost) => command(kind, q, { cost, variant: second.variant });
  await act(adjust('opening', '10', '10000'));
  await act(adjust('in', '20', '13000'));
  await act(adjust('out', '5'));
  const average = (await list()).items.find((i) => i.variant === second.variant);
  assert.equal(average.value, '300000');
  assert.equal(average.average, '12000');
  await app.get(DATA_SOURCE).transaction(async (db) => {
    await selectTenant(db, owner.active.id);
    const [sums] = await db.query(
      'SELECT sum(delta+transit)::int qty,sum(amount)::int val FROM inventory.stock_movements WHERE variant_id=$1',
      [variant],
    );
    assert.deepEqual(sums, { qty: 143, val: 1430000 });
  });
  process.stdout.write(
    'Stok, kartu, jurnal, transfer parsial, konkurensi, valuasi dan opname lulus.\n',
  );
  return variant;
}
