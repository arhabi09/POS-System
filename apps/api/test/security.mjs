import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync, sign } from 'node:crypto';
import { deflateRawSync, crc32 } from 'node:zlib';
import { totpAt } from '@pos/backend-identity';

const decode = (text) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...text].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
};
const step = () => Math.floor(Date.now() / 30000);
const cookieOf = (cookies) => cookies.map((c) => c.name + '=' + c.value).join('; ');

/** XLSX kecil yang mengembang besar saat dibuka. */
function bomb(size) {
  const files = {
    '[Content_Types].xml': '<Types/>',
    'xl/worksheets/sheet1.xml': Buffer.alloc(size, 'a'),
  };
  const parts = [];
  const index = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const body = Buffer.from(data);
    const packed = deflateRawSync(body, { level: 9 });
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt16LE(8, 4);
    head.writeUInt32LE(crc32(body), 10);
    head.writeUInt32LE(packed.length, 14);
    // Ukuran asli sengaja dipalsukan menjadi kecil.
    head.writeUInt32LE(10, 18);
    head.writeUInt16LE(name.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), head, Buffer.from(name), packed);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), head, tail, Buffer.from(name));
    offset += 30 + name.length + packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

export async function securityTests({ app, call, register, emails, password, business }) {
  const { data: account, cookies } = await register();
  const { email } = account.profile;
  const { data: owner } = await call(
    'workspaces',
    { ...business, name: 'Aman', plan: 'Business', requestId: randomUUID() },
    account,
  );
  const outlet = owner.active.outlets[0];
  const login = (secret, status = 201, headers = {}) =>
    call('identity/login', { email, password: secret }, null, status, headers);
  const code = () => emails.get(email).match(/\d{6}/)[0];

  // Header keamanan ada di jawaban sukses maupun galat.
  for (const url of ['/v1/me/permissions', '/v1/tidak-ada']) {
    const { headers } = await app.inject({ url });
    assert.match(headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['cache-control'], 'no-store');
  }

  // Berkas kecil yang mengembang ratusan MB ditolak tanpa menghabiskan memori.
  const before = process.memoryUsage().rss;
  const packed = bomb(400 * 1024 * 1024);
  assert.ok(packed.length < 512 * 1024);
  await call(
    'payments/' + outlet + '/statements',
    { version: 1, id: randomUUID(), bank: 'X', format: 'xlsx', content: packed.toString('base64') },
    owner,
    400,
  );
  assert.ok(process.memoryUsage().rss - before < 900 * 1024 * 1024);

  // Penyerang di belakang proxy menghabiskan jatah alamatnya sendiri, bukan jatah semua orang.
  const from = (ip) => ({ 'x-forwarded-for': ip });
  const guess = (ip) =>
    app.inject({
      method: 'POST',
      url: '/v1/identity/login',
      payload: { email: randomUUID() + '@example.com', password: 'kata-sandi-salah' },
      headers: from(ip),
    });
  const guesses = await Promise.all(Array.from({ length: 62 }, () => guess('198.51.100.7')));
  assert.equal(guesses.filter((r) => r.statusCode === 429).length, 2);
  assert.equal((await guess('198.51.100.8')).statusCode, 401);
  const block = await Promise.all(
    Array.from({ length: 62 }, (_, i) => guess('2001:db8:1:2::' + (i + 1).toString(16))),
  );
  assert.equal(block.filter((r) => r.statusCode === 429).length, 2);

  // Ganti kata sandi: perlu kata sandi lama, sesi lain keluar, sesi ini tetap.
  const second = randomUUID();
  const { data: elsewhere } = await login(password);
  await call('identity/password', { current: 'salah', password: second }, owner, 403);
  await call('identity/password', { current: password, password }, owner, 409);
  await call('identity/password', { current: password, password: 'pendek' }, owner, 400);
  await call('identity/password', { current: password, password: second }, owner);
  await call('me/permissions', undefined, owner);
  await call('me/permissions', undefined, elsewhere, 401);
  await login(password, 401);
  await login(second);

  // Lupa kata sandi: email asing dijawab sama, kode verifikasi biasa tidak berlaku.
  const stranger = randomUUID() + '@example.com';
  const { data: unknown } = await call('identity/password/forgot', { email: stranger });
  assert.deepEqual(unknown, { ok: true });
  assert.equal(emails.has(stranger), false);
  await call('identity/otp', { email });
  const third = randomUUID();
  await call('identity/password/reset', { email, otp: code(), password: third }, null, 401);
  await call('identity/password/forgot', { email });
  const otp = code();
  await call('identity/register', { email, password: third, name: 'X', otp }, null, 401);
  await call('identity/password/reset', { email, otp, password: third });
  await call('identity/password/reset', { email, otp, password: randomUUID() }, null, 401);
  await call('me/permissions', undefined, owner, 401);
  await call('identity/refresh', {}, null, 401, {
    cookie: cookieOf(cookies),
    'x-csrf-token': cookies.find((c) => !c.httpOnly).value,
  });
  const { data: active } = await login(third);

  // Verifikasi dua langkah.
  assert.deepEqual((await call('identity/security', undefined, active)).data, {
    mfa: false,
    recovery: 0,
  });
  await call('identity/mfa/setup', { password: 'salah' }, active, 403);
  await call('identity/mfa/enable', { code: '123123' }, active, 409);
  const { data: setup } = await call('identity/mfa/setup', { password: third }, active);
  assert.match(setup.uri, /^otpauth:\/\/totp\//);
  const secret = decode(setup.secret);
  // Belum dikonfirmasi: login masih seperti biasa.
  assert.ok((await login(third)).data.accessToken);
  await call('identity/mfa/enable', { code: totpAt(secret, step() - 5) }, active, 403);
  const used = totpAt(secret, step());
  const { data: enabled } = await call('identity/mfa/enable', { code: used }, active);
  assert.equal(new Set(enabled.codes).size, 10);
  await call('identity/mfa/setup', { password: third }, active, 409);

  const challenge = async (headers) => {
    const { data, cookies: set } = await login(third, 201, headers);
    assert.deepEqual(Object.keys(data).sort(), ['mfa', 'ticket']);
    assert.equal(set.length, 0);
    return data.ticket;
  };
  const verify = (body, status = 201, headers = {}) =>
    call('identity/mfa/verify', body, null, status, headers);
  const ticket = await challenge();
  await call('me/permissions', undefined, { accessToken: ticket }, 401);
  await verify({ ticket, code: used }, 401);
  await verify({ ticket }, 400);
  const next = totpAt(secret, step() + 1);
  const passed = await verify({ ticket, code: next, trust: true });
  await call('me/permissions', undefined, passed.data);
  await verify({ ticket, code: next }, 401);
  // Peramban tepercaya melewati langkah kedua, peramban lain tidak.
  const trusted = passed.cookies.find((c) => c.name === '__Host-pos-trust');
  assert.ok(trusted.httpOnly && trusted.secure && trusted.sameSite === 'Strict');
  assert.ok((await login(third, 201, { cookie: cookieOf([trusted]) })).data.accessToken);
  await challenge({ cookie: '__Host-pos-trust=' + 'A'.repeat(43) });
  // Aplikasi kasir mendapat sesi tanpa cookie. Kode pemulihan hanya berlaku sekali.
  const android = { 'x-client-platform': 'android' };
  const [recovery] = enabled.codes;
  const phone = await verify(
    { ticket: await challenge(android), recovery: recovery.toLowerCase() },
    201,
    android,
  );
  assert.equal(phone.cookies.length, 0);
  await verify({ ticket: await challenge(), recovery }, 401);
  assert.equal((await call('identity/security', undefined, active)).data.recovery, 9);
  // Lima percobaan menghanguskan tiket, walau kode keenam benar.
  const spent = await challenge();
  for (let i = 0; i < 5; i++) await verify({ ticket: spent, code: '000000' }, 401);
  await verify({ ticket: spent, recovery: enabled.codes[1] }, 401);
  // Batas per akun menahan tiket baru.
  const other = await challenge();
  let limited = 0;
  for (let i = 0; i < 5; i++) {
    const r = await app.inject({
      method: 'POST',
      url: '/v1/identity/mfa/verify',
      payload: { ticket: other, code: '000000' },
    });
    if (r.statusCode === 429) limited++;
  }
  assert.ok(limited > 0);

  // Reset PIN kasir: hanya pemilik, PIN lemah ditolak, kunci terbuka dan sesi kasir berakhir.
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const { data: device } = await call(
    'identity/devices',
    {
      oid: outlet,
      terminal: 'Aman',
      publicKey: publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64'),
    },
    active,
  );
  const cashier = { oid: outlet, name: 'Budi', code: 'B01' };
  for (const pin of ['111111', '123456', '987654', '121212', '456456'])
    await call('identity/cashiers', { ...cashier, pin }, active, 400);
  const { data: made } = await call('identity/cashiers', { ...cashier, pin: '582031' }, active);
  const tid = active.active.id;
  const url = 'identity/devices/' + device.did;
  const header = { 'x-device-id': device.did };
  const unlock = async (pin, status = 201) => {
    const { data } = await call(url + '/challenge', { tid });
    const signature = sign(null, Buffer.from(data.challenge), privateKey).toString('base64');
    return call(
      url + '/token',
      { tid, challenge: data.challenge, signature, code: 'B01', pin },
      null,
      status,
      header,
    );
  };
  const { data: open } = await unlock('582031');
  for (let i = 0; i < 5; i++) await unlock('000000', 401);
  await unlock('582031', 423);
  const locked = (await call('team', undefined, active)).data.members.find(
    (m) => m.id === made.mid,
  );
  assert.equal(locked.pin.locked, true);
  assert.equal(locked.pin.code, 'B01');
  await call('team/pin', { id: made.mid, pin: '123456' }, active, 400);
  await call('team/pin', { id: active.active.mid, pin: '740912' }, active, 409);
  const { data: outsider } = await register();
  const { data: rival } = await call(
    'workspaces',
    { ...business, plan: 'Business', requestId: randomUUID() },
    outsider,
  );
  await call('team/pin', { id: made.mid, pin: '740912' }, rival, 409);
  await call('team/pin', { id: made.mid, pin: '740912' }, active);
  await call('identity/cashier', undefined, open, 401, header);
  await unlock('582031', 401);
  await unlock('740912');

  // PIN pemilik dapat diganti hanya dengan kode email dan permintaan ganti yang tegas.
  const ownerPin = async (body, status = 201) => {
    await call('identity/otp', { email: rival.profile.email });
    const sent = emails.get(rival.profile.email).match(/\d{6}/)[0];
    return call(
      'payments/' + rival.active.outlets[0] + '/pin',
      { otp: sent, ...body },
      rival,
      status,
    );
  };
  await ownerPin({ pin: '111111' }, 400);
  await ownerPin({ pin: '812739' });
  await ownerPin({ pin: '640182' }, 409);
  await ownerPin({ pin: '640182', replace: true });

  // Undangan dibatasi per pengirim dan per penerima.
  const sendInvite = (to) =>
    app.inject({
      method: 'POST',
      url: '/v1/team/invite',
      payload: { email: to, role: 'Kasir', outlet: rival.active.outlets[0] },
      headers: { authorization: 'Bearer ' + rival.accessToken },
    });
  const statuses = [];
  for (let i = 0; i < 12; i++)
    statuses.push((await sendInvite(randomUUID() + '@example.com')).statusCode);
  assert.deepEqual([...new Set(statuses.slice(0, 10))], [201]);
  assert.deepEqual(statuses.slice(10), [429, 429]);

  // Mematikan langkah kedua memerlukan kata sandi dan kode.
  await call(
    'identity/mfa/disable',
    { password: 'salah', recovery: enabled.codes[2] },
    active,
    403,
  );
  await call('identity/mfa/disable', { password: third }, active, 400);
  process.stdout.write('Kata sandi, langkah kedua, PIN, batas percobaan dan berkas XLSX lulus.\n');
}
