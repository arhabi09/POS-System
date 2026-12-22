import assert from 'node:assert/strict';
export async function reportTests(call, app, owner, other) {
  const outlet = owner.active.outlets[0];
  const post = async (body) => (await call('reports', body, owner)).data;
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const filter = { outlet, from: date.slice(0, 7) + '-01', to: date, page: 'summary' };
  await call(
    'reports',
    { type: 'run', filter: { ...filter, outlet: other.active.outlets[0] } },
    owner,
    403,
  );
  await post({ type: 'threshold', outlet, days: 60 });
  const saved = await post({ type: 'save', filter, name: 'Ringkasan toko' });
  const v = await post({ type: 'run', filter });
  assert.equal(v.days, 60);
  assert.equal(v.saved[0].id, saved.id);
  assert.ok(v.pending);
  assert.ok(v.partial);
  assert.ok(v.warnings.some((x) => x.includes('HPP sementara')));
  assert.ok(
    v.tables.receipts.rows
      .find((row) => row.includes('FNB4'))
      .some((cell) => cell.includes('FNB1') && cell.includes('FNB2')),
  );
  const filtered = await app.inject({
    url: '/v1/reports/' + v.id + '/csv?page=receipts&sku=FNB4',
    headers: { authorization: 'Bearer ' + owner.accessToken },
  });
  assert.equal(filtered.statusCode, 200);
  assert.ok(filtered.body.includes('"FNB4"') && !filtered.body.includes('"FNB0"'));
  const after = await post({
    type: 'run',
    filter: {
      ...filter,
      from: date,
      to: new Date(Date.parse(date) + 91 * 86400000).toISOString().slice(0, 10),
    },
  });
  assert.ok(after.tables.dead.rows.some((row) => row.includes('FNB1') && row.includes('Toko')));
  assert.ok(v.tables.stock.rows.some((row) => row.includes('FNB5') && row.includes('Baru')));

  assert.ok(v.tables.receipts.rows.some((row) => row.includes('FNB4')));
  assert.equal(
    v.stats.find((s) => s[0] === 'Transaksi')[1],
    String(
      new Set(v.tables.receipts.rows.filter((r) => !r[3].startsWith('-')).map((r) => r.at(-1)))
        .size,
    ),
  );
  assert.equal((await post({ type: 'open', id: v.id })).at, v.at);
  await post({ type: 'remove', id: saved.id });
  const locked = await post({
    type: 'run',
    filter: { ...filter, from: '2022-01-01', to: '2022-01-31' },
  });
  assert.equal(locked.closed, true);
  assert.equal(locked.tables.receipts.rows.length, 0);
  assert.equal(locked.saved.length, 0);
  for (const ext of ['csv', 'pdf', 'xlsx']) {
    const r = await app.inject({
      url: '/v1/reports/' + v.id + '/' + ext,
      headers: { authorization: 'Bearer ' + owner.accessToken },
    });
    assert.equal(r.statusCode, 200);
    if (ext === 'csv') {
      for (const value of [v.version, v.at, v.stats[0][1], v.outlet, ...v.warnings])
        assert.ok(r.body.includes(value));
    } else assert.equal(r.rawPayload.subarray(0, 2).toString(), ext === 'pdf' ? '%P' : 'PK');
  }
  process.stdout.write('Laporan periode, KPI, filter, cakupan dan tiga ekspor lulus.\n');
}
