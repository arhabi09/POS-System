import { postEventJournal } from '@pos/backend-accounting';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
export async function bookTests(call, owner, app) {
  const path = 'books/' + owner.active.outlets[0],
    date = '2024-01-01';
  const get = async (from = date, to = '2024-01-31') =>
    (await call(path + '?from=' + from + '&to=' + to, undefined, owner)).data;
  const post = (c, status = 201) => call(path, { id: uuid(), ...c }, owner, status);
  const lines = (debit, credit, amount) => [
    { side: 'debit', code: debit, amount },
    { side: 'credit', code: credit, amount },
  ];
  const reason = 'Saldo pemilik';
  const opening = {
    type: 'opening',
    date,
    reason,
    lines: lines('1102', '3101', '20000000'),
    details: [{ code: '1102', label: 'BCA', amount: '20000000' }],
  };
  await post({ ...opening, details: [] }, 422);
  await post({ ...opening, lines: [opening.lines[0], { ...opening.lines[1], amount: '2' }] }, 422);
  await post(opening);
  await post({ type: 'account', code: '6181', name: 'Pemasaran' });
  await post({ type: 'account', code: '6000', name: 'Biaya', heading: true });
  await post({ type: 'mapping', original: '6101', target: '6000', kind: 'cash.out' }, 422);
  await post({ type: 'mapping', original: '6101', target: '6181', kind: 'cash.out' });
  const event = uuid();
  const issue = async (source) =>
    app.get(DATA_SOURCE).transaction(async (db) => {
      await selectTenant(db, owner.active.id);
      return postEventJournal(
        db,
        owner.active.id,
        source,
        '2023-11-12',
        'cash.out',
        [{ debit: '6101', credit: '1102', amount: '70' }],
        owner.active.outlets[0],
      );
    });
  await issue(event);
  await post({ type: 'mapping', original: '6101', target: '6110', kind: 'cash.out' });
  await issue(event);
  await issue(uuid());
  const before = (await get('2023-11-01', '2023-11-30')).rows;
  assert.equal(before.length, 2);
  assert.equal(before.find((l) => l.source === event).debit, '6181');
  assert.equal(before.find((l) => l.source !== event).version, 2);
  const manual = {
    type: 'journal',
    state: 'submit',
    id: uuid(),
    date,
    reason: 'Iklan',
    lines: lines('6181', '1102', '50000'),
  };
  await post(manual);
  await post(manual);
  assert.equal((await get()).current.expenses, '0');
  await post({ type: 'decision', target: manual.id, reason: 'Sesuai', approve: true });
  assert.equal((await get()).current.expenses, '50000');
  await post({ type: 'reverse', date, reason: 'Koreksi', target: manual.id });
  await post({ type: 'reverse', date, reason: 'Ganda', target: manual.id }, 422);
  const rejected = { ...manual, state: 'draft', id: uuid() };
  await post(rejected);
  await post({ type: 'decision', target: rejected.id, reason: 'Masih draf', approve: true }, 422);
  await post({ type: 'submit', target: rejected.id });
  await post({ type: 'submit', target: rejected.id }, 422);
  await post({ type: 'decision', target: rejected.id, reason: 'Periksa jumlah', approve: false });
  await post({
    type: 'asset',
    date,
    start: date,
    name: 'Mesin kopi',
    location: 'Toko',
    months: 12,
    residual: '0',
    cost: '12000000',
    credit: '1102',
  });
  await post({
    type: 'schedule',
    adjust: true,
    date,
    end: '2024-12-31',
    reason: 'Sewa',
    frequency: 'month',
    lines: lines('6110', '1102', '100000'),
  });
  const period = { type: 'period', date, reason: 'Penutupan', reviewed: true };
  await post({ ...period, status: 'locked' }, 422);
  await post({ ...period, status: 'soft' });
  await post({ ...manual, id: uuid(), state: 'post' }, 422);
  await post({ ...manual, id: uuid(), state: 'post', adjust: true });
  await post({ type: 'run', date: '2024-12-31' });
  await post({ type: 'run', date: '2024-12-31' });
  const jan = await get();
  assert.equal(jan.assets[0].accumulated, '1000000');
  assert.equal(jan.current.profit, '-1150000');
  assert.equal(jan.current.cash, '7849860');
  assert.equal(jan.current.difference, '0');
  assert.equal((await get(date, '2024-12-31')).assets[0].book, '0');
  await post({ ...period, status: 'locked' });
  await post({ ...manual, id: uuid(), state: 'post', adjust: true }, 422);
  await post({ ...period, status: 'open', reason: 'Koreksi audit' });
  await post({ ...period, date: '2025-01-01', status: 'locked' });
  assert.equal((await get()).periods.length, 2);
  for (const ext of ['pdf', 'xlsx']) {
    const r = await app.inject({
      method: 'GET',
      url: '/v1/' + path + '?from=' + date + '&to=2024-01-31&format=' + ext,
      headers: { authorization: 'Bearer ' + owner.accessToken },
    });
    assert.equal(r.statusCode, 200);
    assert.equal(r.rawPayload.subarray(0, 2).toString(), ext === 'pdf' ? '%P' : 'PK');
  }
  process.stdout.write('Jurnal, periode, penyusutan, laporan dan ekspor lulus.\n');
}
