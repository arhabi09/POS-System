import { mobileTests } from './mobile.mjs';
import { platformTests } from './platform.mjs';
import { securityTests } from './security.mjs';
import { billingTests } from './billing.mjs';
import { reportTests } from './reports.mjs';
import { kitchenTests } from './kitchen.mjs';
import { bookTests } from './books.mjs';
import { purchaseTests } from './purchasing.mjs';
import { receivingTests } from './receiving.mjs';
import { paymentTests } from './payments.mjs';
import { reviewTests } from './review.mjs';
import { offlineTests } from './offline.mjs';
import { approvalTests, refundTests, shiftControlTests } from './sales-b.mjs';
import { closingTests } from './closing.mjs';
import { salesTests } from './sales.mjs';
import { inventoryTests } from './inventory.mjs';
import { catalogTests } from './catalog.mjs';
// Hanya pada database terisolasi setelah migrasi dan seed.
import assert from 'node:assert/strict';
import { createPublicKey, generateKeyPairSync, sign, verify, randomUUID } from 'node:crypto';
import { createApp } from '../dist/app.factory.js';
import { HealthModule } from '../dist/health/health.module.js';
import { AccountsModule } from '../dist/accounts/accounts.module.js';
import { ConsoleModule } from '../dist/platform/console.module.js';
import { loadEnv } from '../dist/config/env.js';

process.env.QRIS_STORAGE_KEY = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '');
process.env.QRIS_ENABLED_PROFILES = 'ID.TEST.WWW';
const env = loadEnv({
  ...process.env,
  CMS_OWNER_ID: randomUUID(),
  BILLING_CONFIRMATION_TOKEN: randomUUID(),
  NODE_ENV: 'test',
  LOG_LEVEL: 'error',
  TRUST_PROXY: '127.0.0.1',
  RATE_LIMIT_PER_IP: '1000000',
  RATE_LIMIT_PER_SESSION: '1000000',
});
// Hanya untuk menyiapkan akun pengelola, yang memang tidak dapat dibuat oleh pos_app.
const migratorUrl = process.env.MIGRATOR_DATABASE_URL;
assert.ok(migratorUrl, 'MIGRATOR_DATABASE_URL wajib diisi.');
const emails = new Map();
const app = await createApp(env, {
  extraImports: [
    HealthModule.register(env),
    AccountsModule.register(env, (to, subject, text) => {
      emails.set(to, text);
      return Promise.resolve();
    }),
    ConsoleModule.register(env),
  ],
});
await app.init();
const password = randomUUID();
async function call(url, body, session, status = body ? 201 : 200, headers = {}) {
  const res = await app.inject({
    url: '/v1/' + url,
    method: body ? 'POST' : 'GET',
    payload: body,
    headers: { ...headers, ...(session ? { authorization: 'Bearer ' + session.accessToken } : {}) },
  });
  assert.equal(
    res.statusCode,
    status,
    url + ' status ' + String(res.statusCode) + ' ' + res.body.slice(0, 200),
  );
  return { data: res.json().data, error: res.json(), cookies: res.cookies };
}
async function register() {
  const email = randomUUID() + '@example.com';
  await call('identity/otp', { email });
  const otp = emails.get(email).match(/\d{6}/)[0];
  const body = { email, password, name: 'Pemilik', otp };
  const account = await call('identity/register', body);
  await call('identity/register', body, null, 401);
  return account;
}
const business = {
  requestId: randomUUID(),
  name: 'Kedai',
  businessType: 'hybrid',
  outlet: 'Utama',
  plan: 'Starter',
};
try {
  await mobileTests({ call, register, business, password, emails });
  await securityTests({ app, call, register, emails, password, business });
  const email = randomUUID() + '@example.com';
  await call('identity/otp', { email });
  const attempt = { email, name: 'Pemilik', password, otp: '000000' };
  for (let i = 0; i < 5; i++) await call('identity/register', attempt, null, 401);
  await call(
    'identity/register',
    { ...attempt, otp: emails.get(email).match(/\d{6}/)[0] },
    null,
    401,
  );
  await call('team', undefined, { accessToken: 'invalid' }, 401);
  const { data: owner } = await register();
  await call('workspaces', { ...business, plan: 'Free' }, owner, 400);
  const { data: first } = await call('workspaces', business, owner);
  const { data: retry } = await call('workspaces', business, first);
  assert.equal(retry.active.id, first.active.id);
  assert.equal(retry.workspaces.length, 1);
  assert.equal(first.active.is_primary_owner, true);
  await call('team', undefined, owner, 401);
  await call('outlets', { name: 'Dua' }, first, 403);
  const { data: second } = await call(
    'workspaces',
    { ...business, name: 'Toko', plan: 'Business', requestId: randomUUID() },
    first,
  );
  const { data: other } = await call('outlets', { name: 'Dua' }, second);
  assert.equal(other.active.outlets.length, 2);
  // Ubah nama usaha dan outlet: hanya pemilik, nama outlet unik, sesi baru membawa nama baru.
  const [main, extra] = other.active.outlets;
  await call(`outlets/${extra}`, { name: 'utama' }, other, 409);
  await call(`outlets/${randomUUID()}`, { name: 'Tiga' }, other, 403);
  await call(`outlets/${extra}`, { name: '' }, other, 400);
  const { data: renamed } = await call(`outlets/${extra}`, { name: 'Cabang Dua' }, other);
  assert.equal(renamed.active.outletNames[renamed.active.outlets.indexOf(extra)], 'Cabang Dua');
  assert.ok(renamed.active.outlets.includes(main));
  await call('workspace/profile', { name: ' ' }, renamed, 400);
  await call('workspace/profile', { name: 'A', extra: 1 }, renamed, 400);
  const { data: profiled } = await call('workspace/profile', { name: 'Toko Baru' }, renamed);
  assert.equal(profiled.active.name, 'Toko Baru');
  assert.ok(profiled.workspaces.some((w) => w.name === 'Toko Baru'));
  assert.equal(other.workspaces.length, 2);
  const payer = (
    await call('workspaces', { ...business, requestId: randomUUID() }, (await register()).data)
  ).data;
  await platformTests({
    payingTenant: payer.active.id,
    app,
    env: { ...env, MIGRATOR_DATABASE_URL: migratorUrl },
    owner: profiled,
    freeTenant: first.active.id,
    password,
  });
  await bookTests(call, profiled, app);
  const { data: active } = await call('workspaces/select', { id: first.active.id }, other);
  const { data: staff } = await register();
  await call('workspaces/select', { id: first.active.id }, staff, 403);
  await call(
    'team/invite',
    { email: staff.profile.email, role: 'Kasir', outlet: other.active.outlets[0] },
    active,
    403,
  );
  await call(
    'team/invite',
    { email: staff.profile.email, role: 'Kasir', outlet: first.active.outlets[0] },
    active,
  );
  const code = emails.get(staff.profile.email).split('\n').at(-1);
  await call('team/accept', { code }, active, 403);
  const { data: joined } = await call('team/accept', { code }, staff);
  await call('team/accept', { code }, joined, 403);
  assert.ok(!joined.active.permissions.includes('products.view_cost'));
  await call('team', undefined, joined, 403);
  // Staf bukan pemilik tidak dapat mengubah nama usaha atau outlet.
  await call('workspace/profile', { name: 'Diambil alih' }, joined, 403);
  await call(`outlets/${joined.active.outlets[0]}`, { name: 'Diambil alih' }, joined, 403);
  const testOpening = await catalogTests(call, active, joined, app, other.active.id);
  await call(
    'books/' + active.active.outlets[0],
    {
      id: randomUUID(),
      type: 'period',
      date: '2022-01-01',
      status: 'locked',
      reviewed: true,
      reason: 'Tes struk terlambat',
    },
    active,
  );
  const inventoryVariant = await inventoryTests(call, active, joined, app, other.active.outlets[0]);
  await purchaseTests(call, active, joined, app, other.active.outlets[0]);
  const testFilter = {
    outlet: active.active.outlets[0],
    from: '2026-01-01',
    to: '2026-01-31',
    page: 'daily',
  };
  const change = {
    id: joined.active.mid,
    roles: ['Admin', 'Gudang'],
    outlets: joined.active.outlets,
    allowed: ['reports.export'],
    denied: ['products.view_cost'],
    status: 'active',
  };
  await call('team/access', change, joined, 403);
  await call('team/access', { ...change, id: active.active.mid }, active, 403);
  await call('team/access', { ...change, allowed: ['staff.manage'] }, active, 400);
  await call('team/access', { ...change, outlets: other.active.outlets }, active, 403);
  await call('team/access', change, active);
  await call('team/access', { ...change, allowed: ['reports.profit', 'reports.export'] }, active);
  const keep = (
    await call('reports', { type: 'save', name: 'Tes izin', filter: testFilter }, joined)
  ).data;
  await call('audit', { type: 'list' }, joined, 403);
  await call('billing', { type: 'view' }, joined, 403);
  const oldRun = (await call('reports', { type: 'run', filter: testFilter }, joined)).data;
  await call('team/access', change, active);
  await call('reports', { type: 'open', id: oldRun.id }, joined, 403);
  const safe = (await call('reports', { type: 'run', filter: testFilter }, joined)).data;
  assert.ok(safe.saved.some((x) => x.id === keep.id));
  assert.ok(!JSON.stringify(safe.tables.daily).includes('HPP'));
  const { data: access } = await call('me/permissions', undefined, joined);
  assert.ok(access.permissions.includes('reports.export'));
  assert.ok(!access.permissions.includes('products.view_cost'));
  await call('team/access', { ...change, status: 'suspended' }, active);
  await call('me/permissions', undefined, joined, 401);
  await call('team/access', change, active);
  const oid = active.active.outlets[0],
    tid = active.active.id;
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const registration = {
    oid,
    terminal: 'Utama',
    publicKey: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64'),
  };
  await call('identity/devices', registration, joined, 403);
  await call('identity/devices', { ...registration, oid: other.active.outlets[0] }, active, 403);
  const { data: device } = await call('identity/devices', registration, active);
  await call('identity/devices', registration, active, 409);
  const { did } = device;
  const employee = { oid, code: 'K01', pin: '582031', name: 'Rani' };
  const { data: local } = await call('identity/cashiers', employee, active);
  await call('identity/cashiers', employee, active, 409);
  await call('identity/cashiers', { ...employee, code: 'K02' }, active);
  const { data: roster } = await call('team', undefined, active);
  const emailOf = (id) => roster.members.find((m) => m.id === id)?.email;
  assert.equal(emailOf(joined.active.mid), staff.profile.email);
  assert.equal(emailOf(local.mid), null);
  assert.equal(roster.members.find((m) => m.id === local.mid).local, true);
  const endpoint = 'identity/devices/' + did;
  const deviceHeader = { 'x-device-id': did };
  async function proof() {
    const {
      data: { challenge },
    } = await call(endpoint + '/challenge', { tid });
    return {
      challenge,
      tid,
      code: employee.code,
      pin: employee.pin,
      signature: sign(null, Buffer.from(challenge), privateKey).toString('base64'),
    };
  }
  const unlock = (input, status = 201) =>
    call(endpoint + '/token', input, null, status, deviceHeader);
  await unlock({ ...(await proof()), signature: 'A'.repeat(88) }, 401);
  const signed = await proof();
  const { data: session } = await unlock(signed);
  assert.equal(JSON.parse(session.packet.payload).mid, local.mid);
  assert.equal(
    JSON.parse(session.packet.payload).validUntil - JSON.parse(session.packet.payload).issued,
    86400000,
  );
  assert.ok(
    verify(
      null,
      Buffer.from(session.packet.payload),
      createPublicKey({
        key: {
          kty: 'OKP',
          crv: 'Ed25519',
          x: Buffer.from(device.serverKey, 'base64').toString('base64url'),
        },
        format: 'jwk',
      }),
      Buffer.from(session.packet.signature, 'base64'),
    ),
  );
  await unlock(signed, 401);
  await call('identity/cashier', undefined, session, 401);
  await call('identity/cashier', undefined, session, 200, deviceHeader);
  const { data: stock } = await call(
    'identity/cashier/inventory',
    { variant: inventoryVariant },
    session,
    201,
    deviceHeader,
  );
  assert.equal(stock.items[0].average, undefined);
  assert.equal(stock.items[0].store.available, '20');
  // Alur layar stok Android: minta dari Gudang, lalu batalkan; aksi lain ditolak.
  const ask = {
    kind: 'request',
    requestId: randomUUID(),
    variant: inventoryVariant,
    location: 'warehouse',
    quantity: '2',
    reason: 'Rak kosong',
  };
  const { data: asked } = await call(
    'identity/cashier/inventory',
    { variant: inventoryVariant, action: ask },
    session,
    201,
    deviceHeader,
  );
  const mine = asked.documents.find((d) => d.id === ask.requestId);
  assert.equal(mine?.status, 'pending');
  assert.equal(asked.items[0].store.incoming, '2');
  const { data: cancelled } = await call(
    'identity/cashier/inventory',
    {
      variant: inventoryVariant,
      action: {
        kind: 'cancel',
        requestId: randomUUID(),
        variant: inventoryVariant,
        location: 'warehouse',
        reference: ask.requestId,
      },
    },
    session,
    201,
    deviceHeader,
  );
  assert.equal(
    cancelled.documents.some((d) => d.id === ask.requestId),
    false,
  );
  await call(
    'identity/cashier/inventory',
    {
      variant: inventoryVariant,
      action: {
        kind: 'out',
        requestId: randomUUID(),
        variant: inventoryVariant,
        location: 'store',
        quantity: '1',
        reason: 'uji',
      },
    },
    session,
    403,
    deviceHeader,
  );
  const salesHelpers = await salesTests(call, session, deviceHeader, active, app);
  await paymentTests(call, session, deviceHeader, active, app, salesHelpers, emails);
  const { approve } = await approvalTests(call, session, deviceHeader, active, app);
  await refundTests(call, session, deviceHeader, active, app, approve, salesHelpers);
  const independent = await register();
  const { data: foreign } = await call(
    'workspaces',
    { ...business, requestId: randomUUID() },
    independent.data,
  );
  const isolated = (await call('audit', { type: 'list', action: 'Refund' }, foreign)).data;
  assert.deepEqual(isolated.entries, []);
  assert.deepEqual(isolated.alerts, []);
  await shiftControlTests(call, session, deviceHeader, active, app, approve, salesHelpers);
  await closingTests(call, session, deviceHeader, active, app, salesHelpers);
  await offlineTests(call, session, deviceHeader, active, app, salesHelpers);
  await reviewTests(call, session, deviceHeader, active, app, approve, salesHelpers);
  await kitchenTests(call, active, session, deviceHeader, approve, salesHelpers, app);
  const late = salesHelpers.saleOf('1', '20000');
  late.businessDate = '2022-01-01';
  assert.deepEqual(await salesHelpers.push([late]), ['conflict']);
  await reportTests(call, app, active, other);
  await testOpening();
  await billingTests(call, app, active, env.BILLING_CONFIRMATION_TOKEN, salesHelpers);
  const path = 'books/' + active.active.outlets[0];
  const view = (await call(path + '?from=2020-01-01&to=2030-12-31', undefined, active)).data;
  assert.ok(view.late.some((x) => x.id === late.eventId));
  assert.ok(!view.rows.some((x) => x.source === late.eventId));
  assert.equal(view.current.difference, '0');
  assert.ok(view.rows.some((x) => x.kind === 'stock.sale' && x.order_id));
  assert.ok(view.blockers.length);
  for (const side of ['Piutang', 'Utang']) {
    const sum = view.bills.filter((b) => b.side === side).reduce((n, b) => n + Number(b.amount), 0);
    assert.equal(sum, Number(side === 'Piutang' ? view.current.receivable : view.current.payable));
  }
  const { data: scan } = await call(
    'identity/cashier/catalog',
    { query: '0000123', quantity: '10' },
    session,
    201,
    deviceHeader,
  );
  assert.equal(scan[0].price, '18000');
  await call(
    'identity/cashier/catalog',
    { query: '0000123', quantity: '1', outlet: other.active.outlets[0] },
    session,
    403,
    deviceHeader,
  );
  await call('team', undefined, session, 401);
  await call('identity/cashier', undefined, active, 401, deviceHeader);
  for (let n = 0; n < 5; n++) await unlock({ ...(await proof()), pin: '000000' }, 401);
  await unlock(await proof(), 423);
  const { data: replacement } = await unlock({ ...(await proof()), code: 'K02' });
  await call('identity/cashier', undefined, session, 401, deviceHeader);
  await call('identity/cashier', undefined, replacement, 200, deviceHeader);
  await call('identity/cashier/lock', {}, replacement, 201, deviceHeader);
  await call('identity/cashier', undefined, replacement, 401, deviceHeader);
  const { data: renewed } = await unlock({ ...(await proof()), code: 'K02' });
  const retail = (data, status = 201) =>
    call('identity/cashier/catalog/retail', data, renewed, status, deviceHeader);
  const box = { name: 'Susu kotak', price: '6500', barcode: '00078942' };
  const secondCashier = roster.members.find((m) => m.pin?.code === 'K02');
  const accessRetail = (allowed, roles = ['Kasir']) =>
    call(
      'team/access',
      {
        id: secondCashier.id,
        roles,
        allowed,
        denied: [],
        outlets: [oid],
        status: 'active',
      },
      active,
    );
  await accessRetail(['products.create']);
  await retail(box, 403);
  const profileType = (businessType) =>
    call('workspace/profile', { name: active.active.name, businessType }, active);
  await profileType('retail');
  await accessRetail([]);
  await retail(box, 403);
  await accessRetail(['products.create']);
  await retail({ ...box, price: '0' }, 400);
  await retail({ ...box, barcode: 'A,B' }, 400);
  await retail({ ...box, tenantId: other.active.id }, 400);
  await retail({ ...box, barcode: '0000123' }, 409);
  const { data: created } = await retail(box);
  await retail(box, 409);
  const history = (await call('catalog/history/' + created.id, undefined, active)).data;
  assert.equal(history[0].actor, secondCashier.display_name);
  const matched = (
    await call(
      'identity/cashier/catalog',
      { query: box.barcode, quantity: '1' },
      renewed,
      201,
      deviceHeader,
    )
  ).data;
  assert.equal(matched[0].name, box.name);
  assert.equal(matched[0].unit, 'PCS');
  await receivingTests({
    call,
    owner: active,
    clerk: renewed,
    header: deviceHeader,
    access: accessRetail,
    app,
    mid: secondCashier.id,
    did,
    code: box.barcode,
  });
  await profileType('hybrid');
  await call('identity/devices/revoke', { did }, active);
  await call('identity/cashier', undefined, renewed, 401, deviceHeader);
  await call('identity/cashier', undefined, replacement, 401, deviceHeader);
  await unlock({ ...(await proof()), code: 'K02' }, 403);
  const login = { email: owner.profile.email, password };
  await call('identity/login', { ...login, password: randomUUID() }, null, 401);
  const { data: logged, cookies } = await call('identity/login', login);
  assert.ok(cookies.some((c) => c.httpOnly && c.secure && c.sameSite === 'Strict'));
  const headers = {
    cookie: cookies.map((c) => c.name + '=' + c.value).join('; '),
    'x-csrf-token': cookies.find((c) => !c.httpOnly).value,
  };
  await call('identity/refresh', {}, null, 403, { cookie: headers.cookie });
  const rotate = () => call('identity/refresh', {}, null, 201, headers);
  const [a, b] = await Promise.all([rotate(), rotate()]);
  assert.equal(a.data.accessToken, b.data.accessToken);
  assert.equal(a.cookies[0].value, b.cookies[0].value);
  const { data: devices } = await call('identity/sessions', undefined, logged);
  assert.equal(devices.length, 2);
  await call('identity/revoke', { id: devices.find((device) => !device.current).id }, logged);
  await call('me/permissions', undefined, active, 401);
  await call('me/permissions', undefined, logged);
  const freshHeaders = {
    cookie: a.cookies.map((c) => c.name + '=' + c.value).join('; '),
    'x-csrf-token': headers['x-csrf-token'],
  };
  await call('identity/refresh', {}, null, 201, freshHeaders);
  await call('identity/refresh', {}, null, 401, headers);
  await call('me/permissions', undefined, logged, 401);
  const android = await call('identity/login', login, null, 201, {
    'x-client-platform': 'android',
  });
  assert.equal(android.cookies.length, 0);
  await call('identity/devices/finish', {}, android.data);
  await call('identity/devices', undefined, android.data, 401);
  const again = await call('identity/login', login);
  await call('identity/logout', { all: true }, null, 201, {
    cookie: again.cookies.map((c) => c.name + '=' + c.value).join('; '),
    'x-csrf-token': again.cookies.find((c) => !c.httpOnly).value,
  });
  await call('me/permissions', undefined, again.data, 401);
  await call('me/permissions', undefined, logged, 401);
  await call('me/permissions', undefined, active, 401);
  process.stdout.write('Akun, onboarding, isolasi usaha, izin, perangkat, PIN dan sesi lulus.\n');
} finally {
  await app.close();
}
