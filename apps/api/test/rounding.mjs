import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { calculateCart } from '@pos/business-logic';

// Sisa pembulatan: baris gratis tidak minus dan retur bertahap mengembalikan persis isi struk (NFR-05).
export async function roundingTests({ call, session, header, owner, db, approve, helpers }) {
  const base = helpers.saleOf('3', '3333');
  const [first] = base.payload.lines;
  const second = { ...first, id: randomUUID(), quantity: '1' };
  const free = { ...second, id: randomUUID(), discount: { kind: 'percent', value: '100' } };
  const lines = [first, second, free];
  const rates = {
    discount: { kind: 'amount', value: '1001' },
    serviceRate: '5',
    taxRate: '11',
    taxIncluded: false,
  };
  const totals = calculateCart({
    lines: lines.map(({ id, price, quantity, discount }) => ({ id, price, quantity, discount })),
    ...rates,
  });
  assert.equal(totals.lines[2].total, '0');
  // Aplikasi lama memberi sisa diskon ke baris gratis. Total struknya sama, jadi tetap diterima.
  const old = structuredClone(totals);
  old.lines[1].orderDiscount = String(Number(old.lines[1].orderDiscount) - 1);
  old.lines[1].net = String(Number(old.lines[1].net) + 1);
  Object.assign(old.lines[2], { orderDiscount: '1', net: '-1', total: '-1' });
  const saleWith = (sent) => ({
    ...base.payload,
    ...rates,
    id: randomUUID(),
    lines,
    totals: sent,
    payment: { tendered: sent.total, change: '0' },
  });
  const send = (payload) =>
    helpers.push([
      { ...helpers.event('sales.order.completed', payload), dependsOn: base.dependsOn },
    ]);
  const wrong = { ...old, service: String(Number(old.service) + 1) };
  assert.deepEqual(await send(saleWith(wrong)), ['rejected']);
  const sale = saleWith(old);
  assert.deepEqual(await send(sale), ['accepted']);
  const stored = await db((tx) =>
    tx.query('SELECT id,total::int total FROM sales.order_items WHERE order_id=$1', [sale.id]),
  );
  for (const l of totals.lines)
    assert.equal(stored.find((x) => x.id === l.id).total, Number(l.total));

  let paid = 0;
  const giveBack = async (picks) => {
    const { data: a } = await approve({
      code: 'K02',
      pin: '582031',
      action: 'refund',
      reference: sale.id,
      amount: totals.total,
    });
    const body = {
      order: sale.id,
      lines: picks.map((l) => ({ item: l.id, quantity: '1', condition: 'resellable' })),
      reason: 'Uji pembulatan',
      approval: a.approval,
    };
    const { data } = await call('identity/cashier/refund', body, session, 201, header);
    paid += Number(data.amount);
    const path = 'identity/cashier/receipts/' + sale.receipt;
    const { data: found } = await call(path, undefined, session, 200, header);
    assert.equal(
      found.items.reduce((n, i) => n + Number(i.returned), 0),
      paid,
    );
  };
  await giveBack([first]);
  await giveBack([first, free]);
  await giveBack([first, second]);
  assert.equal(paid, Number(totals.total));
  const accounts = await db((tx) =>
    tx.query(
      `SELECT account,sum(amount)::int balance FROM (
 SELECT credit account,amount FROM accounting.event_journals WHERE source=$1
 UNION ALL SELECT debit,-amount FROM accounting.event_journals WHERE source IN (SELECT id FROM sales.refunds WHERE order_id=$1)) x
 WHERE account IN ('4101','4102','2102') GROUP BY 1 ORDER BY 1`,
      [sale.id],
    ),
  );
  assert.deepEqual(
    accounts,
    ['2102', '4101', '4102'].map((account) => ({ account, balance: 0 })),
  );
  const range = `from=${base.businessDate}&to=${base.businessDate}`;
  const { data: books } = await call(`books/${owner.active.outlets[0]}?${range}`, undefined, owner);
  const rows = books.products.filter((p) => p.receipt === sale.receipt);
  assert.equal(rows.length, 8);
  assert.equal(
    rows.reduce((n, p) => n + Number(p.net), 0),
    0,
  );
  process.stdout.write('Sisa diskon, layanan dan pajak pada jual dan retur lulus.\n');
}
