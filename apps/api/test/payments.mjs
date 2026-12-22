import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DATA_SOURCE } from '@pos/backend-shared-kernel/database';
import { selectTenant } from '@pos/backend-core';

export async function paymentTests(
  call,
  session,
  header,
  owner,
  app,
  { saleOf, event, push, offer, grant, serviceVariant },
  emails,
) {
  const outlet = owner.active.outlets[0];
  const customer = randomUUID();
  const cashier = (route, body, status = body ? 201 : 200) =>
    call('identity/cashier/' + route, body, session, status, header);
  const profile = { id: customer, name: 'Sinta', phone: '081234567890' };
  await cashier('customers', profile);
  await cashier('customers', profile);
  await cashier('customers', { ...profile, id: randomUUID(), phone: '+62 812-3456-7890' });
  const list = async () => (await cashier('customers?q=Sinta')).data;
  const rows = await list();
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row.duplicate));
  const web = 'customers/' + outlet;
  const disposable = randomUUID();
  await cashier('customers', { id: disposable, name: 'Profil uji', phone: '081234567891' });
  const download = () =>
    app.inject({
      method: 'GET',
      url: '/v1/audit/profile/' + disposable,
      headers: { authorization: 'Bearer ' + owner.accessToken },
    });
  const exported = await download();
  assert.equal(exported.statusCode, 200);
  assert.equal(exported.json().name, 'Profil uji');
  await call(web, { type: 'archive', id: disposable }, owner);
  await call(web, { type: 'archive', id: disposable }, owner, 409);
  assert.equal((await download()).statusCode, 403);
  await app.get(DATA_SOURCE).transaction(async (tx) => {
    await selectTenant(tx, owner.active.id);
    assert.deepEqual(
      await tx.query('SELECT name,phone FROM customer.customers WHERE id=$1', [disposable]),
      [{ name: 'Pelanggan anonim', phone: null }],
    );
  });
  await call(web, { type: 'limit', id: customer, amount: '100' }, owner);
  const price = (await offer('0000123', '1')).price;
  const bill = (kind) => {
    const sale = saleOf('1', price);
    return event('sales.order.completed', {
      ...sale.payload,
      payment: { tendered: '0', change: '0' },
      credit: {
        kind,
        customer,
        dueDate: sale.businessDate,
        ...(kind === 'kasbon' ? { offline: true } : {}),
      },
    });
  };
  const a = bill('kasbon'),
    b = bill('tempo');
  const denied = event('sales.order.completed', {
    ...a.payload,
    credit: { ...a.payload.credit, offline: false },
  });
  assert.deepEqual(await push([denied]), ['rejected']);
  assert.deepEqual(await push([a, b]), ['accepted', 'accepted']);
  assert.deepEqual(await push([a, b]), ['duplicate', 'duplicate']);
  const current = async () => (await list()).find((c) => c.id === customer);
  assert.equal((await current()).balance, String(2 * Number(price)));
  await call(web, { type: 'archive', id: customer }, owner, 409);
  const payment = {
    id: randomUUID(),
    customer,
    items: [
      { order: a.payload.id, amount: price },
      { order: b.payload.id, amount: '100' },
    ],
  };
  await cashier('collections', payment);
  await cashier('collections', payment);
  assert.equal((await current()).balance, String(Number(price) - 100));
  await cashier('collections', { ...payment, items: payment.items.slice(1) }, 409);
  await app.get(DATA_SOURCE).transaction(async (db) => {
    await selectTenant(db, owner.active.id);
    const [order] = await db.query('SELECT flags FROM sales.orders WHERE id=$1', [a.payload.id]);
    assert.ok(order.flags.includes('credit_limit'));
    const journals = await db.query(
      'SELECT debit,credit FROM accounting.event_journals WHERE source=$1',
      [payment.id],
    );
    assert.deepEqual(journals, [{ debit: '1101', credit: '1103' }]);
    const moves = await db.query(
      'SELECT kind FROM cash_management.drawer_movements WHERE id=ANY($1::uuid[])',
      [[a.payload.id, b.payload.id, payment.id]],
    );
    assert.deepEqual(moves, [{ kind: 'in' }]);
  });
  const url = 'payments/' + outlet;
  const raw =
    '00020101021126580011ID.TEST.WWW011993600000000000000000209TEST123450303UMI51440014ID.CO.QRIS.WWW0215ID00000000000000303UMI5204581253033605802ID5910WARUNG UJI6007JAKARTA61051234562100706TERM016304BFE8';
  const pin = '812739';
  const email = owner.profile.email;
  await call('identity/otp', { email });
  await call(url + '/pin', { pin, otp: emails.get(email).match(/\d{6}/)[0] }, owner);
  assert.equal(
    (await call(url + '/preview', { payload: raw }, owner)).data.nmid,
    'ID0000000000000',
  );
  await call(url + '/preview', { payload: raw + 'x' }, owner, 400);
  const method = randomUUID();
  const command = {
    type: 'method',
    method,
    version: 0,
    channel: 'qris',
    account: 'Bank 123',
    provider: 'ID.TEST.WWW',
    enabled: true,
    verification: 'cashier',
    id: randomUUID(),
    payload: raw,
  };
  await call(url, { command, pin: '111111' }, owner, 403);
  await call(url, { command, pin }, owner);
  await call(url, { command, pin }, owner);
  assert.equal((await cashier('payments')).data[0].payload, raw);
  const qrSale = saleOf('1', '100000');
  const start = Date.now() - 1000;
  const qr = event('sales.order.completed', {
    ...qrSale.payload,
    credit: {
      kind: 'digital',
      report: {
        id: randomUUID(),
        method,
        version: 1,
        reference: 'Q-001',
        issuedAt: new Date(start).toISOString(),
        expiresAt: new Date(start + 300000).toISOString(),
        confirmed: true,
      },
    },
    payment: { tendered: '50000', change: '10000' },
  });
  assert.deepEqual(await push([qr]), ['accepted']);
  assert.deepEqual(await push([qr]), ['duplicate']);
  const ledger = (await call(url, undefined, owner)).data;
  assert.equal(ledger.receipts.length, 1);
  assert.equal(Number(ledger.receipts[0].amount), 60000);
  await app.get(DATA_SOURCE).transaction(async (db) => {
    await selectTenant(db, owner.active.id);
    const [cash] = await db.query(
      'SELECT amount,tendered,change FROM payment.payments WHERE order_id=$1 AND method=$2',
      [qr.payload.id, 'cash'],
    );
    assert.deepEqual([cash.amount, cash.tendered, cash.change].map(Number), [40000, 50000, 10000]);
  });
  assert.equal(ledger.reports[0].accepted, true);
  assert.ok(!JSON.stringify(ledger).includes(raw));
  await call(
    url,
    {
      command: { ...command, version: 1, id: randomUUID(), enabled: false, payload: undefined },
      pin,
    },
    owner,
  );
  assert.deepEqual((await cashier('payments')).data, []);
  const bankMethod = randomUUID();
  await call(
    url,
    {
      command: {
        ...command,
        id: randomUUID(),
        method: bankMethod,
        channel: 'transfer',
        provider: 'BANK',
        verification: 'verifier',
        payload: undefined,
      },
      pin,
    },
    owner,
  );
  const report = randomUUID();
  const split = event('sales.order.completed', {
    ...saleOf('1', price).payload,
    payment: { tendered: '1000', change: '0' },
    credit: {
      kind: 'digital',
      transfer: {
        id: report,
        method: bankMethod,
        version: 1,
        reference: 'B-001',
        confirmed: false,
      },
    },
  });
  assert.deepEqual(await push([split]), ['accepted']);
  const pending = (await call(url + '/verification', undefined, owner)).data.find(
    (r) => r.id === report,
  );
  assert.equal(pending.accepted, null);
  assert.equal(pending.amount, String(Number(price) - 1000));
  const approve = { command: { type: 'decide', id: randomUUID(), report, accept: true } };
  await call(url, approve, owner);
  await call(url, approve, owner);
  const content = Buffer.from(
    'reference,amount,date,description\nB-001,' +
      pending.amount +
      ',' +
      a.businessDate +
      ',Pembayaran',
  ).toString('base64');
  for (let i = 0; i < 2; i++)
    await call(
      url + '/statements',
      { version: 1, id: randomUUID(), bank: 'Bank 123', format: 'csv', content },
      owner,
    );
  const result = (await call(url, undefined, owner)).data;
  assert.equal(result.statements.length, 1);
  assert.equal(result.receipts.length, 2);
  const twice = async (command, withPin = false) => {
    const body = withPin ? { command, pin } : { command };
    await call(url, body, owner);
    await call(url, body, owner);
  };
  await twice({
    type: 'match',
    id: randomUUID(),
    statement: result.statements[0].id,
    items: [{ source: result.sources[0].id, amount: pending.amount }],
  });
  const proof = async (mid = owner.active.mid) =>
    app.get(DATA_SOURCE).transaction(async (db) => {
      await selectTenant(db, owner.active.id);
      const id = randomUUID();
      await db.query(
        "INSERT INTO file_storage.files(tenant_id,id,owner_id,module,content_type,size,checksum,object_key,status) VALUES($1,$2,$3,'payment','image/png',10,'fixture',$4,'ready')",
        [owner.active.id, id, mid, id],
      );
      return id;
    });
  await twice({
    type: 'deposit',
    id: randomUUID(),
    customer,
    amount: '1000000',
    account: 'Bank 123',
    reference: 'DEP-01',
    evidence: await proof(),
  });
  await twice({ type: 'redeem', id: randomUUID(), customer, amount: '1000', order: b.payload.id });
  assert.equal((await current()).balance, String(Number(price) - 1100));
  for (const gross of ['2000', '58000']) {
    await twice({
      type: 'settle',
      id: randomUUID(),
      payment: ledger.receipts[0].id,
      gross,
      fee: '50',
      date: a.businessDate,
      reference: randomUUID(),
      bank: 'Bank 123',
      evidence: await proof(),
    });
  }
  await twice(
    {
      type: 'refund',
      id: randomUUID(),
      payment: ledger.receipts[0].id,
      amount: '1000',
      reason: 'Koreksi',
      evidence: await proof(),
    },
    true,
  );
  const updated = (await call(url, undefined, owner)).data;
  assert.equal(updated.statements[0].status, 'matched');
  assert.equal(Number(updated.deposits[0].balance), 999000);
  const settled = updated.receipts.find((r) => r.id === ledger.receipts[0].id);
  assert.equal(Number(settled.unsettled), 0);
  assert.equal(Number(settled.refunded), 1000);
  await app.get(DATA_SOURCE).transaction(async (db) => {
    await selectTenant(db, owner.active.id);
    const [move] = await db.query(
      'SELECT amount::int value FROM cash_management.drawer_movements WHERE id=$1',
      [split.payload.id],
    );
    assert.equal(move.value, 1000);
  });
  for (const destination of [
    { type: 'refund', account: 'Bank Test' },
    { type: 'deposit', customer, consent: true },
  ]) {
    const extraId = randomUUID();
    const report = {
      type: 'report',
      id: extraId,
      order: qr.payload.id,
      method,
      version: 1,
      amount: '2000',
      reference: randomUUID(),
      evidence: await proof(qr.payload.cashier),
      issuedAt: new Date(start).toISOString(),
      expiresAt: new Date(start + 300000).toISOString(),
      paidAt: new Date(start + 500).toISOString(),
    };

    const incoming = await cashier('payments', report);
    assert.equal(incoming.data.status, 'review');
    const paymentId = randomUUID();
    await twice({ type: 'decide', id: paymentId, report: extraId, accept: true });
    await twice({
      type: 'settle',
      id: randomUUID(),
      payment: paymentId,
      gross: '2000',
      fee: '0',
      bank: 'Bank 123',
      reference: randomUUID(),
      date: a.businessDate,
      evidence: await proof(),
    });
    await twice(
      {
        type: 'resolve',
        id: randomUUID(),
        payment: paymentId,
        destination,
        reason: 'Bukti diverifikasi',
        evidence: await proof(),
      },
      true,
    );
    const state = (await call(url, undefined, owner)).data;
    assert.equal(state.receipts.find((r) => r.id === paymentId).needs_resolution, false);
    assert.equal(
      Number(state.deposits[0].balance),
      destination.type === 'deposit' ? 1001000 : 999000,
    );
  }
  const cancelled = {
    type: 'cancelled',
    id: randomUUID(),
    method,
    version: 1,
    amount: '2500',
    reference: randomUUID(),
    evidence: await proof(),
  };
  await twice(cancelled);
  const waiting = (await call(url + '/verification', undefined, owner)).data.find(
    (r) => r.id === cancelled.id,
  );
  assert.equal(waiting.review_reason, 'cancelled');
  assert.equal(waiting.receipt, 'Keranjang batal');
  const unmatched = randomUUID();
  await twice({ type: 'decide', id: unmatched, report: cancelled.id, accept: true });
  const reviewed = (await call(url, undefined, owner)).data;
  assert.ok(reviewed.qrisVersions.some((m) => m.method_id === method && m.version === 1));
  assert.equal(Number(reviewed.receipts.find((r) => r.id === unmatched).excess), 2500);
  await twice({
    type: 'settle',
    id: randomUUID(),
    payment: unmatched,
    gross: '2500',
    fee: '0',
    bank: 'Bank 123',
    reference: randomUUID(),
    date: a.businessDate,
    evidence: await proof(),
  });
  await twice(
    {
      type: 'resolve',
      id: randomUUID(),
      payment: unmatched,
      destination: { type: 'refund', account: 'Bank Test' },
      reason: 'Keranjang batal',
      evidence: await proof(),
    },
    true,
  );
  const customerLedger = (await call(web + '/' + customer + '/payments', undefined, owner)).data;
  assert.equal(customerLedger.balance, '1001000');
  assert.ok(
    customerLedger.history.some((row) => row.kind === 'Pakai deposit' && row.amount === '-1000'),
  );
  // PAY-02: exercise both allocations without relying on catalog prices or inventory.
  const prepaid = randomUUID();
  await cashier('customers', { id: prepaid, name: 'Budi' });
  await twice({
    type: 'deposit',
    id: randomUUID(),
    customer: prepaid,
    amount: '1000000',
    account: 'Bank 123',
    reference: 'DEP-02',
    evidence: await proof(),
  });
  await call(web, { type: 'archive', id: prepaid }, owner, 409);
  await call('team/access', grant, owner);
  for (const amount of ['750000', '150000']) {
    const sale = saleOf('1', amount);
    Object.assign(sale.payload.lines[0], { variant: serviceVariant, incidental: 'Pemasangan' });
    const invoice = event('sales.order.completed', {
      ...sale.payload,
      payment: { tendered: '0', change: '0' },
      credit: { kind: 'tempo', customer: prepaid, dueDate: sale.businessDate },
    });
    assert.deepEqual(await push([invoice]), ['accepted']);
    await twice({
      type: 'redeem',
      id: randomUUID(),
      customer: prepaid,
      amount,
      order: invoice.payload.id,
    });
  }
  await call('team/access', { ...grant, allowed: [] }, owner);
  const depositLedger = (await call(web + '/' + prepaid + '/payments', undefined, owner)).data;
  assert.equal(depositLedger.balance, '100000');
  assert.equal(depositLedger.history.length, 3);
  const day = (await call('cash/' + outlet + '/day?date=' + a.businessDate, undefined, owner)).data;
  assert.ok(day.provisional);
  assert.ok(day.shifts.find((s) => s.id === a.payload.shift));
  const cashUrl = 'cash/' + outlet;
  await call(
    cashUrl + '/policy',
    {
      categories: ['Operasional'],
      perTransaction: '50000',
      daily: '1000000',
      approvalFrom: '25000',
      proofRequired: false,
      drawerLimit: '500000',
    },
    owner,
  );
  const expense = {
    id: randomUUID(),
    kind: 'expense',
    amount: '2000',
    shift: a.payload.shift,
    category: 'Operasional',
    reason: 'Kantong',
    recipient: 'Toko Plastik',
  };
  assert.equal((await call(cashUrl + '/requests', expense, owner)).data.status, 'posted');
  const assigned = (await call(cashUrl + '/assigned?date=' + a.businessDate, undefined, owner))
    .data;
  assert.equal(assigned.totals, undefined);
  assert.ok(assigned.rows.some((r) => r.id === expense.id));
  const { id: closing, report: closed } = (
    await call(cashUrl + '/closings', { date: a.businessDate }, owner)
  ).data;
  for (const [format, signature] of [
    ['pdf', '%PDF'],
    ['xlsx', 'PK'],
  ]) {
    const file = await app.inject({
      url: '/v1/' + cashUrl + '/closings/' + closing + '/' + format,
      headers: { authorization: 'Bearer ' + owner.accessToken },
    });
    assert.equal(file.statusCode, 200);
    assert.equal(file.rawPayload.subarray(0, signature.length).toString(), signature);
    assert.match(file.headers['content-disposition'], /^attachment/);
  }
  assert.equal(Number(closed.totals.expected), Number(day.totals.expected) - 2000);
  assert.equal(Number(closed.totals.expense), Number(day.totals.expense) + 2000);
  assert.equal(closed.provisional, true);
  process.stdout.write(
    'Pelanggan, limit kasbon, tempo, pelunasan parsial, QRIS, transfer, mutasi, kas kecil dan rekap lulus.\n',
  );
}
