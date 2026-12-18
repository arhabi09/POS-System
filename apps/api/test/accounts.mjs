// Hanya pada database terisolasi setelah migrasi dan seed.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../dist/app.factory.js';
import { HealthModule } from '../dist/health/health.module.js';
import { AccountsModule } from '../dist/accounts/accounts.module.js';
import { loadEnv } from '../dist/config/env.js';

const env = loadEnv({ ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'error' });
const emails = new Map();
const app = await createApp(env, {
  extraImports: [
    HealthModule.register(env),
    AccountsModule.register(env, (to, subject, text) => {
      emails.set(to, text);
      return Promise.resolve();
    }),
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
  assert.equal(res.statusCode, status, url + ' status ' + String(res.statusCode));
  return { data: res.json().data, cookies: res.cookies };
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
  assert.equal(other.workspaces.length, 2);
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
  const { data: access } = await call('me/permissions', undefined, joined);
  assert.ok(access.permissions.includes('reports.export'));
  assert.ok(!access.permissions.includes('products.view_cost'));
  await call('team/access', { ...change, status: 'suspended' }, active);
  await call('me/permissions', undefined, joined, 401);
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
  const again = await call('identity/login', login);
  await call('identity/logout', { all: true }, null, 201, {
    cookie: again.cookies.map((c) => c.name + '=' + c.value).join('; '),
    'x-csrf-token': again.cookies.find((c) => !c.httpOnly).value,
  });
  await call('me/permissions', undefined, again.data, 401);
  await call('me/permissions', undefined, logged, 401);
  await call('me/permissions', undefined, active, 401);
  process.stdout.write('Akun, onboarding, isolasi usaha, izin dan sesi lulus.\n');
} finally {
  await app.close();
}
