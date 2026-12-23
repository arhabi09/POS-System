import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import { settleShift } from '@pos/backend-sales';
import { canonicalJson } from '@pos/business-logic';

// Setelah tutup paksa: penjualan terlambat, antrean yang ditolak, selisih kas dan kunci bulan.
export async function closingTests(call, session, header, owner, app, helpers) {
  const { event, offer, saleOf } = helpers;
  const outlet = owner.active.outlets[0];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const db = (work) =>
    app.get(DATA_SOURCE).transaction(async (tx) => {
      await selectTenant(tx, owner.active.id);
      return work(tx);
    });
  const push = async (events) =>
    (
      await call(
        'sync/push',
        {
          deviceId: header['x-device-id'],
          schemaVersion: 1,
          deviceTime: new Date().toISOString(),
          events,
        },
        session,
        201,
        header,
      )
    ).data.events;
  const statuses = async (events) => (await push(events)).map((r) => r.status);
  const queue = async () => (await call(`sales/${outlet}/review`, undefined, owner)).data;
  const shiftOn = async (id, date = today) =>
    (await call(`sales/${outlet}?date=${date}`, undefined, owner)).data.shifts.find(
      (s) => s.id === id,
    );
  const settle = (id, body, status = 201) => call(`sales/shifts/${id}/settle`, body, owner, status);
  const { price } = await offer('0000123', '1');
  const sale = (shift, dependsOn = [], extra = {}) => {
    const s = saleOf('1', price);
    const payload = { ...s.payload, shift };
    return {
      ...s,
      ...extra,
      payload,
      dependsOn,
      payloadHash: createHash('sha256').update(canonicalJson(payload)).digest('hex'),
    };
  };
  const close = (shift, total, extra = {}) =>
    event(
      'shift.closed',
      {
        shift,
        counted: total ? { 1000: String(total / 1000) } : {},
        countedTotal: String(total),
        expected: String(total),
      },
      extra,
    );

  // Penjualan yang dibuat sebelum Owner menutup paksa shift tetap dibukukan.
  const forced = saleOf('1', price).payload.shift;
  const before = await shiftOn(forced);
  assert.equal(before.status, 'closed');
  assert.equal(before.countedTotal, null);
  const late = sale(forced);
  assert.deepEqual(await statuses([late]), ['accepted']);
  assert.deepEqual(await statuses([late]), ['duplicate']);
  const flagged = (await queue()).orders.find((o) => o.id === late.payload.id);
  assert.ok(flagged.flags.includes('shift_closed'));
  const total = Number(late.payload.totals.total);
  const expected = Number(before.expected) + total;
  assert.equal(Number((await shiftOn(forced)).expected), expected);

  // Rekap untuk kasir sama dengan laci server, dan shift lain tidak terbaca.
  const recap = (id, status = 200) =>
    call(`identity/cashier/shifts/${id}`, undefined, session, status, header);
  const { entries } = (await recap(forced)).data;
  const sign = { sale: 1, in: 1, out: -1, refund: -1 };
  assert.equal(
    entries.reduce((n, e) => n + (sign[e.kind] ?? 0) * Number(e.amount), 0) +
      Number(before.openingCash),
    expected,
  );
  const sum = (kind) =>
    entries.filter((e) => e.kind === kind).reduce((n, e) => n + Number(e.amount), 0);
  assert.equal(sum('returned'), Number(before.refunds));
  assert.equal(entries.filter((e) => e.kind === 'void').length, before.voids);
  const digital = await db((tx) =>
    tx.query(
      `SELECT coalesce(sum(r.amount),0)::int s FROM payment.reports r JOIN payment.operations o ON o.id=r.id
 LEFT JOIN payment.decisions d ON d.report_id=r.id WHERE o.shift_id=$1 AND d.accepted IS DISTINCT FROM false`,
      [forced],
    ),
  );
  assert.equal(sum('qris') + sum('transfer') + sum('edc') + sum('wallet'), digital[0].s);
  await recap(randomUUID(), 422);

  // Hitungan kas dari perangkat diterima sekali; penutupan kedua disimpan sebagai bukti.
  await settle(forced, { reason: 'Tanpa hitungan' }, 422);
  const counted = Math.floor(expected / 1000) * 1000 - 2000;
  const short = counted - expected;
  assert.deepEqual(await statuses([close(forced, counted)]), ['accepted']);
  const second = close(forced, 1000);
  assert.deepEqual(await push([second]), [
    { eventId: second.eventId, status: 'rejected', message: 'Shift sudah ditutup.' },
  ]);
  assert.equal(
    (await queue()).conflicts.find((c) => c.eventId === second.eventId).message,
    'Shift sudah ditutup.',
  );
  assert.equal((await shiftOn(forced)).forcedReason, before.forcedReason);

  // Selisih disetujui orang lain, dijurnal, dan penjualan terlambat memunculkan sisa baru.
  await assert.rejects(
    db(async (tx) => {
      const [s] = await tx.query('SELECT cashier FROM sales.shifts WHERE id=$1', [forced]);
      return settleShift(
        tx,
        { tid: owner.active.id, mid: s.cashier, owner: false },
        forced,
        { reason: 'Sendiri' },
        { expected: async () => '0', journal: async () => true },
      );
    }),
    { code: 'SALES_SELF_APPROVAL' },
  );
  await settle(forced, { reason: 'Isi ulang', counted: '1' }, 422);
  const { data: first } = await settle(forced, { reason: 'Uang robek' });
  assert.equal(Number(first.amount), short);
  await settle(forced, { reason: 'Uang robek' }, 422);
  assert.deepEqual(await statuses([sale(forced)]), ['accepted']);
  assert.equal(Number((await settle(forced, { reason: 'Susulan' })).data.amount), -total);
  assert.equal(Number((await shiftOn(forced)).settled), short - total);
  await db(async (tx) => {
    const [j] = await tx.query(
      "SELECT sum(j.amount)::float s FROM accounting.event_journals j JOIN sales.shift_settlements x ON x.id=j.source WHERE x.shift_id=$1 AND j.debit='6230' AND j.credit='1101'",
      [forced],
    );
    assert.equal(j.s, total - short);
  });
  await assert.rejects(
    db((tx) => tx.query('UPDATE sales.shift_settlements SET amount=1')),
    { code: '42501' },
  );

  // Satu event yang ditolak tidak menahan event sah di belakangnya.
  const shift = randomUUID();
  const openedAt = new Date().toISOString();
  const open = event('shift.opened', { shift, openedAt, openingCash: '50000' });
  const twin = event('shift.opened', { shift: randomUUID(), openedAt, openingCash: '0' });
  const orphan = sale(twin.payload.shift, [twin.eventId]);
  const cash = event(
    'cash.moved',
    { id: randomUUID(), shift, direction: 'in', amount: '5000', reason: 'Receh' },
    { dependsOn: [open.eventId] },
  );
  const reply = await push([open, twin, orphan, cash]);
  assert.deepEqual(
    reply.map((r) => r.status),
    ['accepted', 'rejected', 'rejected', 'accepted'],
  );
  const evidence = (await queue()).conflicts.find((c) => c.eventId === orphan.eventId);
  assert.equal(evidence.receipt, orphan.payload.receipt);
  assert.equal(evidence.total, orphan.payload.totals.total);
  assert.equal(evidence.message, 'Bergantung pada event yang ditolak.');
  assert.deepEqual(await statuses([twin, orphan]), ['rejected', 'rejected']);
  assert.equal((await queue()).conflicts.filter((c) => c.eventId === orphan.eventId).length, 1);
  assert.deepEqual(await statuses([close(shift, 55000)]), ['accepted']);
  await settle(shift, { reason: 'Pas' }, 422);

  // Bulan tidak bisa dikunci sebelum selisih kas disetujui.
  const book = 'books/' + outlet;
  const past = '2023-06-10';
  const blockers = async (from, to) =>
    (await call(`${book}?from=${from}&to=${to}`, undefined, owner)).data.blockers;
  const variance = async (from = '2023-06-01', to = '2023-06-30') =>
    (await blockers(from, to)).filter((b) => b.reason === 'Selisih kas belum disetujui').length;
  const lock = (status) =>
    call(
      book,
      {
        id: randomUUID(),
        type: 'period',
        date: '2023-06-01',
        reason: 'Penutupan',
        reviewed: true,
        status: 'locked',
      },
      owner,
      status,
    );
  const old = randomUUID();
  const oldOpen = event(
    'shift.opened',
    { shift: old, openedAt: past + 'T03:00:00.000Z', openingCash: '50000' },
    { businessDate: past },
  );
  assert.deepEqual(
    await statuses([
      oldOpen,
      close(old, 45000, { businessDate: past, dependsOn: [oldOpen.eventId] }),
    ]),
    ['accepted', 'accepted'],
  );
  for (const c of (await queue()).conflicts)
    await call('sales/reviews', { kind: 'conflict', id: c.id, note: 'Diperiksa' }, owner);
  // Konflik yang sudah ditinjau tidak lagi muncul sebagai peringatan laporan.
  const { data: summary } = await call(
    'reports',
    { type: 'run', filter: { outlet, from: today, to: today, page: 'summary' } },
    owner,
  );
  assert.ok(!summary.warnings.some((w) => w.includes('Konflik sinkronisasi')));
  assert.equal(await variance(), 1);
  assert.equal(await variance('2023-07-01', '2023-07-31'), 0);
  await lock(422);
  assert.equal(Number((await settle(old, { reason: 'Kurang setor' })).data.amount), -5000);
  assert.equal(await variance(), 0);
  await lock(201);
  // Bulan terkunci menahan transaksi mundur sebagai konflik, bukan membukukannya.
  const backdated = sale(old, [], { businessDate: past });
  assert.deepEqual(await statuses([backdated]), ['conflict']);

  // Perangkat yang lama tidak melapor menahan bulan berjalan sampai sinkron lagi.
  const stale = async (lastSync, pending = 0, failed = 0) => {
    const now = new Date().toISOString();
    await call(
      'sync/status',
      { pending, failed, lastSync, deviceTime: now, appVersion: '1.0.0' },
      session,
      201,
      header,
    );
    const month = today.slice(0, 7);
    return (await blockers(month + '-01', today)).filter(
      (b) => b.reason === 'Perangkat belum sinkron' && b.source === header['x-device-id'],
    ).length;
  };
  assert.equal(await stale(new Date(Date.now() - 3600_000).toISOString()), 1);
  assert.equal(await stale(new Date().toISOString(), 1), 1);
  // Event yang ditolak sudah tersimpan di server, jadi tidak menahan bulan selamanya.
  assert.equal(await stale(new Date().toISOString(), 0, 1), 0);
  process.stdout.write('Penjualan terlambat, bukti antrean, selisih kas dan kunci bulan lulus.\n');
}
