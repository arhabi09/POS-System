import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { selectTenant } from '@pos/backend-core';
import { billing, reserveUpload, changeFree } from '@pos/backend-subscription';
import { DataSource } from 'typeorm';
import { hashPassword, totpAt } from '@pos/backend-identity';
import { ConsoleModule } from '../dist/platform/console.module.js';
import { createApp } from '../dist/app.factory.js';
import { HealthModule } from '../dist/health/health.module.js';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';

const decode = (text) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...text].map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
};
const now = () => Math.floor(Date.now() / 30000);

/** Konsol platform: OPS-01 sampai OPS-07. Akun dibuat langsung oleh migrator seperti perintah CLI. */
export async function platformTests({ app, env, owner, freeTenant, password: ownerPassword }) {
  const migrator = new DataSource({ type: 'postgres', url: env.MIGRATOR_DATABASE_URL });
  await migrator.initialize();
  const db = app.get(DATA_SOURCE);
  const email = randomUUID() + '@example.com';
  const password = randomUUID();
  const [{ id: admin }] = await migrator.query(
    'INSERT INTO platform.admins(email,name,password_hash,id) VALUES($1,$2,$3,$4) RETURNING id',
    [email, 'Pengelola', await hashPassword(password), env.CMS_OWNER_ID],
  );
  const call = async (
    url,
    { body, cookie, status = body ? 201 : 200, headers = {}, on = app } = {},
  ) => {
    const res = await on.inject({
      url: '/v1/platform/' + url,
      method: body ? 'POST' : 'GET',
      payload: body,
      headers: { 'x-pos-console': '1', ...(cookie ? { cookie } : {}), ...headers },
    });
    assert.equal(res.statusCode, status, `platform/${url} status ${res.statusCode} ${res.body}`);
    return { data: res.json().data, raw: res.body, cookies: res.cookies };
  };
  const enter = async (secret, step) => {
    const { data } = await call('login', { body: { email, password } });
    const res = await call('verify', { body: { ticket: data.ticket, code: totpAt(secret, step) } });
    return res.cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  };
  try {
    // Tanpa header khusus atau tanpa sesi tidak ada yang terbuka.
    await call('login', {
      body: { email, password },
      status: 403,
      headers: { 'x-pos-console': '' },
    });
    for (const path of ['me', 'overview', 'shops', `shops/${owner.active.id}`, 'devices', 'server'])
      await call(path, { status: 401 });
    // Akun usaha bukan akun pengelola, dan sebaliknya.
    await call('login', {
      body: { email: owner.profile.email, password: ownerPassword },
      status: 401,
    });
    await call('overview', {
      status: 401,
      headers: { authorization: 'Bearer ' + owner.accessToken },
    });
    const tenantLogin = await app.inject({
      url: '/v1/identity/login',
      method: 'POST',
      payload: { email, password },
    });
    assert.equal(tenantLogin.statusCode, 401);
    // Kata sandi benar saja belum memberi sesi; autentikator dipasang lebih dulu.
    const first = await call('login', { body: { email, password } });
    assert.ok(first.data.enroll);
    assert.equal(first.cookies.length, 0);
    const secret = decode(first.data.enroll.secret);
    // Tiket pengelola tidak berlaku di jalur akun usaha.
    const mixed = await app.inject({
      url: '/v1/identity/mfa/verify',
      method: 'POST',
      payload: { ticket: first.data.ticket, code: totpAt(secret, now()), trust: false },
    });
    assert.equal(mixed.statusCode, 401);
    await call('verify', { body: { ticket: first.data.ticket, code: '000000' }, status: 401 });
    const step = now();
    const good = { ticket: first.data.ticket, code: totpAt(secret, step) };
    const verified = await call('verify', { body: good });
    const [cookie] = verified.cookies;
    assert.ok(cookie.httpOnly && cookie.secure && cookie.sameSite === 'Strict');
    const session = `${cookie.name}=${cookie.value}`;
    await call('verify', { body: good, status: 401 });
    // Kode yang sama tidak dapat dipakai lagi dengan tiket baru, dan rahasia tidak dibagikan ulang.
    const second = await call('login', { body: { email, password } });
    assert.equal(second.data.enroll, null);
    await call('verify', { body: { ...good, ticket: second.data.ticket }, status: 401 });

    assert.deepEqual((await call('me', { cookie: session })).data, { name: 'Pengelola', email });
    const overview = await call('overview', { cookie: session });
    assert.ok(overview.data.shops.total >= 2);
    assert.equal(
      Object.values(overview.data.shops.states).reduce((a, b) => a + b, 0),
      overview.data.shops.total,
    );
    // Pada jalur dev worker berjalan bersama; saat uji lokal tidak, dan itu wajib terlihat.
    assert.equal(overview.data.services.length, 4);
    const list = await call(`shops?q=${encodeURIComponent(owner.active.name)}`, {
      cookie: session,
    });
    const shop = list.data.items.find((item) => item.id === owner.active.id);
    assert.equal(shop.plan, owner.active.plan);
    assert.equal(shop.state, 'trialing');
    assert.equal(shop.usage.outlets.used, owner.active.outlets.length);
    assert.ok(!list.raw.includes(owner.profile.email));
    const none = await call('shops?q=tidak-ada-toko-ini', { cookie: session });
    assert.equal(none.data.total, 0);
    await call('shops?state=ngawur', { cookie: session, status: 400 });
    const detail = await call('shops/' + owner.active.id, { cookie: session });
    assert.equal(detail.data.owner.email, owner.profile.email);
    await call('shops/' + randomUUID(), { cookie: session, status: 404 });
    await call('devices?health=late', { cookie: session });
    const path = 'shops/' + freeTenant;
    assert.equal(detail.data.canManageFree, true);
    await call(path + '/free', { body: { enabled: true }, status: 401 });
    await call(path + '/free', { cookie: session, body: { enabled: true } });
    const granted = (await call(path, { cookie: session })).data.shop;
    assert.equal(granted.plan, 'Free');
    assert.equal(granted.usage.products.limit, 1000);
    assert.equal(granted.state, 'active');
    // Mutasi sementara sengaja dibatalkan agar fixture onboarding tetap sama.
    await assert.rejects(
      db.transaction(async (tx) => {
        await selectTenant(tx, freeTenant);
        await tx.query("UPDATE subscription.subscriptions SET ends=now()-interval '1 day'");
        const free = await billing(tx, { type: 'view' }, admin);
        assert.equal(free.free, true);
        assert.equal(free.status, 'active');
        assert.deepEqual(free.reminders, []);
        assert.deepEqual(free.invoices, []);
        await assert.rejects(billing(tx, { type: 'renew', enabled: true }, admin), /Free/);
        await assert.rejects(
          billing(tx, { ...free.choice, type: 'order', voucher: '' }, admin),
          /Free/,
        );
        await reserveUpload(tx, 250000000);
        await assert.rejects(reserveUpload(tx, 250000001), /Kuota/);
        await changeFree(tx, false, admin);
        assert.equal((await billing(tx, { type: 'view' }, admin)).status, 'expired');
        const ordered = await billing(tx, { ...free.choice, type: 'order', voucher: '' }, admin);
        assert.equal(ordered.invoices[0].total, 49000);
        await assert.rejects(changeFree(tx, true, admin), /tagihan/);
        throw new Error('rollback-free-fixture');
      }),
      /rollback-free-fixture/,
    );
    await call(path + '/free', { cookie: session, body: { enabled: true }, status: 422 });
    await call(path + '/free', { cookie: session, body: { enabled: false } });
    assert.equal((await call(path, { cookie: session })).data.shop.plan, 'Starter');
    const server = await call('server', { cookie: session });
    assert.ok(server.data.databaseBytes > 0 && server.data.memory.total > 0);
    // Tidak ada angka uang atau isi transaksi di jawaban mana pun.
    for (const { raw } of [overview, list, detail, server])
      assert.doesNotMatch(raw, /"(total_amount|amount|payload|receipt|revenue|price|cost|pin)"/i);
    const events = await migrator.query(
      'SELECT event,subject_id FROM identity.security_logs WHERE user_id=$1 ORDER BY id',
      [admin],
    );
    for (const event of [
      'platform.login',
      'platform.mfa_failed',
      'platform.shop_viewed',
      'platform.free_granted',
      'platform.free_revoked',
    ])
      assert.ok(
        events.some((row) => row.event === event),
        event,
      );

    // Role aplikasi tidak dapat membaca lintas usaha tanpa sesi atau membuat pengelola sendiri.
    const denied = async (sql, pattern, values) => {
      await assert.rejects(() => db.query(sql, values), pattern);
    };
    await denied("SELECT * FROM platform.shops('palsu',NULL)", /tidak berlaku/);
    await denied("SELECT * FROM platform.devices('palsu',NULL)", /tidak berlaku/);
    await denied('SELECT token_hash FROM platform.sessions', /permission denied/);
    await denied(
      "INSERT INTO platform.admins(email,name,password_hash) VALUES('x@example.com','x','x')",
      /permission denied/,
    );
    await denied("UPDATE platform.admins SET password_hash='x'", /permission denied/);
    await db.transaction(async (tx) => {
      await tx.query("SELECT set_config('app.platform','on',true)");
      assert.equal((await tx.query('SELECT id FROM core.tenants')).length, 0);
      await tx.query('SELECT id FROM platform.shops($1,NULL)', [cookie.value]);
      assert.equal((await tx.query('SELECT id FROM core.tenants')).length, 0);
    });

    // Pembaruan otomatis tidak memperpanjang sesi; 30 menit diam dan 8 jam mengakhirinya.
    const age = (column, interval) =>
      migrator.query(
        `UPDATE platform.sessions SET ${column}=now()+$2::interval WHERE admin_id=$1`,
        [admin, interval],
      );
    await age('seen_at', '-20 minutes');
    await call('me', { cookie: session, headers: { 'x-pos-idle': '1' } });
    const idle = () =>
      migrator.query(
        "SELECT now()-seen_at>interval '19 minutes' old FROM platform.sessions WHERE admin_id=$1",
        [admin],
      );
    assert.equal((await idle())[0].old, true);
    await call('me', { cookie: session });
    assert.equal((await idle())[0].old, false);
    await age('seen_at', '-31 minutes');
    await call('me', { cookie: session, status: 401 });
    await age('seen_at', '0');
    await age('expires_at', '-1 second');
    await call('me', { cookie: session, status: 401 });

    // Keluar mencabut sesi di server, begitu juga penonaktifan akun.
    await migrator.query('UPDATE platform.admins SET last_step=0 WHERE id=$1', [admin]);
    const again = await enter(secret, now());
    await call('logout', { body: {}, cookie: again });
    await call('me', { cookie: again, status: 401 });
    await migrator.query('UPDATE platform.admins SET last_step=0 WHERE id=$1', [admin]);
    const last = await enter(secret, now());
    await call('me', { cookie: last });

    // Error server tercatat tanpa isi, dan alamat di luar daftar tidak melihat apa pun.
    const limited = await createApp(
      { ...env, ADMIN_ALLOWED_IPS: ['203.0.113.0/24'] },
      {
        extraImports: [
          HealthModule.register(env),
          ConsoleModule.register({
            ...env,
            CMS_OWNER_ID: randomUUID(),
            ADMIN_ALLOWED_IPS: ['203.0.113.0/24'],
          }),
        ],
      },
    );
    await limited.init();
    try {
      const headers = { 'x-forwarded-for': '203.0.113.9' };
      await call('me', { cookie: last, status: 404, on: limited });
      // Sesi, kata sandi dan tiket sah milik UUID lama ditolak setelah konfigurasi berganti.
      const denied = { cookie: last, on: limited, headers, status: 401 };
      for (const route of ['me', 'overview', 'shops', path, 'devices', 'server'])
        await call(route, denied);
      await call(path + '/free', { ...denied, body: { enabled: true } });
      await call('login', { ...denied, body: { email, password } });
      const pending = await call('login', { body: { email, password } });
      await migrator.query('UPDATE platform.admins SET last_step=0 WHERE id=$1', [admin]);
      await call('verify', {
        ...denied,
        body: { ticket: pending.data.ticket, code: totpAt(secret, now()) },
      });
    } finally {
      await limited.close();
    }
    const unset = { ...env, CMS_OWNER_ID: undefined };
    const closed = await createApp(unset, {
      extraImports: [HealthModule.register(unset), ConsoleModule.register(unset)],
    });
    await closed.init();
    try {
      await call('login', { body: { email, password }, on: closed, status: 404 });
      await call('me', { cookie: last, on: closed, status: 404 });
    } finally {
      await closed.close();
    }
    // Tiket diputus di tengah: Redis menolak perintah karena tipe kunci berbeda.
    const { createHash } = await import('node:crypto');
    const ticket = randomUUID();
    const { REDIS } = await import('../dist/infrastructure/redis.module.js');
    await app
      .get(REDIS, { strict: false })
      .hset('platform:ticket:' + createHash('sha256').update(ticket).digest('hex'), { a: 1 });
    await call('verify', { body: { ticket, code: '123456' }, status: 500 });
    let found;
    for (let i = 0; i < 20 && !found; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const { data } = await call('server', { cookie: last });
      found = data.errors.find((e) => e.route === '/v1/platform/verify');
    }
    assert.ok(found?.count >= 1);
    assert.ok(!JSON.stringify(found).includes(ticket));

    await migrator.query('UPDATE platform.admins SET active=false WHERE id=$1', [admin]);
    await call('me', { cookie: last, status: 401 });
    await call('login', { body: { email, password }, status: 401 });
    process.stdout.write('Konsol platform lulus.\n');
  } finally {
    await migrator.destroy();
  }
}
