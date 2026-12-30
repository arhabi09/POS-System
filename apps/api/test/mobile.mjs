import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
export async function mobileTests({ call, register, business, password, emails }) {
  const account = (await register()).data;
  const session = (
    await call('workspaces', { ...business, requestId: randomUUID(), plan: 'Lite' }, account)
  ).data;
  const {
    id: tid,
    outlets: [oid],
  } = session.active;
  const headers = { 'x-client-platform': 'android', 'x-mobile-session': 'personal' };
  const login = (
    await call('identity/login', { email: account.profile.email, password }, null, 201, headers)
  ).data;
  const owner = (await call('mobile/refresh', { refreshToken: login.refreshToken })).data;
  assert.ok(owner.refreshToken && owner.refreshToken !== login.refreshToken);
  const day = new Date().toISOString().slice(0, 10);
  const filter = { outlet: oid, from: day, to: day };
  await call('mobile/overview', { ...filter, outlet: randomUUID() }, owner, 403);
  const data = (await call('mobile/overview', filter, owner)).data;
  assert.ok(data.stats.some(([label]) => label === 'Laba kotor'));
  const result = (await call('reports', { type: 'run', filter }, owner)).data;
  for (const format of ['xlsx', 'pdf']) {
    const file = (await call('mobile/export', { id: result.id, format }, owner)).data;
    assert.ok(Buffer.from(file, 'base64').length > 100);
  }
  async function connect() {
    const keys = generateKeyPairSync('ed25519');
    const publicKey = keys.publicKey.export({ format: 'jwk' }).x;
    const { challenge } = (await call('identity/devices/' + oid + '/challenge', { tid })).data;
    const proof = {
      oid,
      challenge,
      signature: sign(null, Buffer.from(challenge), keys.privateKey).toString('base64'),
      publicKey: Buffer.from(publicKey, 'base64url').toString('base64'),
    };
    const opened = (await call('mobile/sell', proof, owner)).data;
    await call('mobile/sell', proof, owner, 401);
    assert.equal(opened.cashier.solo, true);
    assert.equal(opened.cashier.onlineOnly, true);
    return opened;
  }
  const first = await connect(),
    second = await connect();
  const checkout = (s, status = 201, release = false) =>
    call('mobile/checkout', { release }, s.cashier, status, { 'x-device-id': s.binding.did });
  const proof = { did: first.binding.did, oid, sid: first.cashier.sid };
  await call('mobile/renew', { ...proof, sid: randomUUID() }, owner, 401);
  assert.ok((await call('mobile/renew', proof, owner)).data.accessToken);
  await checkout(first);
  await checkout(second, 409);
  await checkout(first, 201, true);
  await checkout(second);
  await checkout(second, 201, true);
  const usage = (await call('billing', { type: 'view' }, owner)).data.used;
  assert.equal(usage.devices, 0);
  assert.equal(usage.staff, 0);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const device = (
    await call(
      'identity/devices',
      {
        oid,
        terminal: 'Toko',
        publicKey: publicKey
          .export({ format: 'der', type: 'spki' })
          .subarray(-32)
          .toString('base64'),
      },
      owner,
    )
  ).data;
  const user = { oid, name: 'Budi', code: 'K01', pin: '582031' };
  const { mid } = (await call('identity/cashiers', user, owner)).data;
  const path = 'identity/devices/' + device.did;
  const { challenge } = (await call(path + '/challenge', { tid })).data;
  const did = { 'x-device-id': device.did };
  const staff = (
    await call(
      path + '/token',
      {
        tid,
        challenge,
        signature: sign(null, Buffer.from(challenge), privateKey).toString('base64'),
        pin: user.pin,
        code: user.code,
      },
      null,
      201,
      did,
    )
  ).data;
  assert.equal(staff.packet, undefined);
  assert.equal(staff.onlineOnly, true);
  await call('mobile/overview', filter, staff, 403, did);
  await call('mobile/access', { id: mid, sections: ['stock'] }, owner);
  const report = (await call('mobile/overview', filter, staff, 201, did)).data;
  assert.ok(report.tables.stock);
  assert.equal(report.tables.receipts, undefined);
  assert.deepEqual(report.stats, []);
  await call('mobile/access', { id: mid, sections: [] }, owner);
  await call('mobile/overview', filter, staff, 403, did);
  await checkout(first, 409);
  const admin = (await register()).data;
  const email = admin.profile.email;
  await call('team/invite', { email, role: 'Admin', outlet: oid }, owner);
  const joined = (await call('team/accept', { code: emails.get(email).split('\n').at(-1) }, admin))
    .data;
  const signed = (await call('identity/login', { email, password }, null, 201, headers)).data;
  const mobile = signed.active
    ? signed
    : (await call('workspaces/select', { id: tid }, signed)).data;
  await call('mobile/overview', filter, mobile, 403);
  await call('mobile/access', { id: joined.active.mid, sections: ['stock'] }, owner);
  await call('reports', { type: 'run', filter }, mobile, 403);
  await call('mobile/counts', { outlet: oid }, mobile, 403);
  const scoped = (await call('mobile/overview', filter, mobile)).data;
  assert.ok(scoped.tables.stock);
  assert.equal(scoped.tables.receipts, undefined);
  assert.deepEqual(scoped.stats, []);
  await call('mobile/access', { id: joined.active.mid, sections: [] }, owner);
  await call('mobile/overview', filter, mobile, 403);
}
