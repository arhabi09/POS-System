import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
export async function billingTests(call, app, owner, secret, sales) {
  const tenant = owner.active.id;
  const sql = (query) =>
    app.get(DATA_SOURCE).transaction(async (db) => {
      await selectTenant(db, tenant);
      return db.query(query);
    });
  const run = async (body = { type: 'view' }, code = 201) =>
    (await call('billing', body, owner, code)).data;
  const before = await run();
  assert.equal(before.status, 'trialing');
  assert.equal(before.limits.products, 10000);
  assert.equal(before.pricing.monthly.Lite, 49000);
  assert.deepEqual(before.pricing.limits.Business, {
    devices: 6,
    staff: 20,
    products: null,
    outlets: 3,
  });
  await run({ ...before.choice, type: 'order', plan: 'Free' }, 400);
  const order = { ...before.choice, type: 'order', months: 3 };
  await run({ ...order, voucher: 'INVALID' }, 422);
  await run({ ...order, plan: 'Enterprise' }, 422);
  const i = (await run(order)).invoices[0];
  assert.equal(i.total, 282150);
  const pdf = async () => {
    const r = await app.inject({
      url: '/v1/billing/' + i.id + '/pdf',
      headers: { authorization: 'Bearer ' + owner.accessToken },
    });
    assert.equal(r.statusCode, 200);
    return r.rawPayload;
  };
  const bytes = await pdf();
  assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
  const event = (invoice) => ({
    tenant,
    event: randomUUID(),
    transaction: randomUUID(),
    invoice: invoice.id,
    amount: invoice.total,
    currency: 'IDR',
    paid: true,
  });
  const confirm = async (body, status = 201) =>
    (await call('billing/confirm', body, null, status, { authorization: 'Bearer ' + secret })).data;
  const e = event(i);
  await call('billing/confirm', e, owner, 403);
  await confirm({ ...e, currency: 'USD' }, 400);
  await confirm({ ...e, amount: 1 }, 422);
  await confirm({ ...e, paid: false, event: randomUUID() });
  assert.equal((await run()).status, 'trialing');
  const results = await Promise.all([confirm(e), confirm(e)]);
  assert.equal(results.filter((x) => x.activated).length, 1);
  assert.equal((await confirm({ ...e, event: randomUUID() })).duplicate, true);
  assert.deepEqual(await pdf(), bytes);
  const paid = await run();
  assert.equal(paid.status, 'active');
  assert.equal((await run({ type: 'renew', enabled: false })).status, 'cancelled');
  assert.equal((await run({ type: 'renew', enabled: true })).end, paid.end);
  const extra = await run({ ...order, addons: { ...order.addons, devices: 1 } });
  assert.equal(extra.limits.devices, 2);
  await confirm({ ...event(extra.invoices[0]), transaction: e.transaction }, 409);
  assert.equal((await run()).limits.devices, 2);
  await confirm(event(extra.invoices[0]));
  assert.equal((await run()).limits.devices, 3);
  const upgrade = await run({ ...order, plan: 'Business' });
  assert.equal(upgrade.invoices[0].kind, 'upgrade');
  assert.equal(upgrade.choice.plan, 'Starter');
  await confirm(event(upgrade.invoices[0]));
  const next = await run(order);
  assert.equal(next.choice.plan, 'Business');
  assert.equal(next.next.plan, 'Starter');
  await confirm(event(next.invoices[0]));
  assert.equal((await run()).choice.plan, 'Business');
  await sql("UPDATE subscription.subscriptions SET ends=now()-interval '1 minute'");
  assert.equal((await run()).choice.plan, 'Starter');
  for (const n of [7, 3, 1]) {
    await sql("UPDATE subscription.subscriptions SET ends=now()+interval '" + n + " days'");
    assert.ok((await run()).reminders[0].startsWith('H-' + n + ' '));
  }
  await sql("UPDATE subscription.subscriptions SET ends=now()-interval '1 day'");
  assert.equal((await run()).status, 'past_due');
  await sql("UPDATE subscription.subscriptions SET ends=now()-interval '8 days'");
  const suspended = await run();
  assert.equal(suspended.status, 'suspended');
  const held = sales.saleOf('1', '20000');
  held.businessDate = '2022-01-01';
  held.occurredAt = '2022-01-01T03:00:00.000Z';
  assert.deepEqual(await sales.push([held]), ['conflict']);
  assert.deepEqual(await sales.push([held]), ['duplicate']);
  await call('catalog/master', { name: 'Kilogram', code: 'KG' }, owner, 403);
  assert.deepEqual(await sales.push([sales.saleOf('1', '20000')]), ['rejected']);
  const report = await call(
    'reports',
    {
      type: 'run',
      filter: { outlet: owner.active.outlets[0], from: '2022-01-01', to: '2022-01-01' },
    },
    owner,
  );
  const download = await app.inject({
    url: '/v1/reports/' + report.data.id + '/csv',
    headers: { authorization: 'Bearer ' + owner.accessToken },
  });
  assert.equal(download.statusCode, 200);
  await confirm(event(suspended.invoices[0]));
  assert.equal((await run()).status, 'active');
  process.stdout.write(
    'Langganan, tagihan, prorata, kuota, pembatasan, PDF dan aktivasi idempoten lulus.\n',
  );
}
