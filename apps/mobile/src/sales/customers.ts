import { writeLocal } from '../sales/db';
import { request, Unreachable } from '../terminal';
import type { SalesDb } from './db';
import { customerPhone, type Customer } from './credit';
import { uuidv7 } from './uuid';

const route = 'identity/cashier/customers';

export async function saveCustomer(db: SalesDb, name: string, phone: string) {
  if (!name.trim() || name.trim().length > 120) throw new Error('Nama pelanggan wajib diisi.');
  const customer = {
    id: uuidv7(),
    name: name.trim(),
    phone: customerPhone(phone),
    balance: '0',
    limit: '500000',
    duplicate: false,
  };
  await db.runAsync(
    'INSERT INTO customers(id,profile,pending) VALUES(?,?,1)',
    customer.id,
    JSON.stringify(customer),
  );
  return { ...customer, pending: true };
}

export async function sendCustomers(db: SalesDb, token: string, did: string) {
  const rows = await db.getAllAsync<{ profile: string }>(
    'SELECT profile FROM customers WHERE pending=1',
  );
  for (const row of rows) {
    const { id, name, phone } = JSON.parse(row.profile) as Customer;
    await request(route, { id, name, ...(phone ? { phone } : {}) }, token, did);
    await db.runAsync('UPDATE customers SET pending=0 WHERE id=?', id);
  }
}

export async function refreshCustomers(db: SalesDb, token: string, did: string) {
  const rows = await request<Customer[]>(route, undefined, token, did);
  await writeLocal(db, async (tx) => {
    await tx.runAsync(
      'DELETE FROM customers WHERE pending=0 AND id NOT IN (SELECT value FROM json_each(?))',
      JSON.stringify(rows.map((c) => c.id)),
    );
    for (const { id, name, phone, balance, limit, duplicate } of rows) {
      await tx.runAsync(
        'INSERT INTO customers(id,profile,pending) VALUES(?,?,0) ON CONFLICT(id) DO UPDATE SET profile=excluded.profile,pending=0',
        id,
        JSON.stringify({ id, name, phone, balance, limit, duplicate }),
      );
    }
  });
  return new Set(rows.map((c) => c.id));
}

export async function directory(db: SalesDb, token: string | undefined, did: string) {
  let active: Set<string> | undefined;
  if (token) {
    try {
      await sendCustomers(db, token, did);
      active = await refreshCustomers(db, token, did);
    } catch (e) {
      if (!(e instanceof Unreachable)) throw e;
    }
  }
  const rows = await db.getAllAsync<{ profile: string; pending: number; recent: string | null }>(
    `SELECT profile,pending,recent FROM customers ORDER BY recent DESC,json_extract(profile,'$.name')`,
  );
  const queued = await db.getAllAsync<{
    id: string;
    total: number;
  }>(`SELECT json_extract(body,'$.payload.credit.customer') id,
  sum(CAST(json_extract(body,'$.payload.totals.total') AS INTEGER)) total
  FROM local_outbox WHERE type='sales.order.completed' AND status IN ('pending','retry')
  AND json_extract(body,'$.payload.credit.kind') IN ('kasbon','tempo') GROUP BY 1`);
  const pendingByCustomer = new Map(queued.map((item) => [item.id, item.total]));
  const people = rows
    .map(({ profile, pending, recent }) => ({
      ...(JSON.parse(profile) as Customer),
      pending: !!pending,
      recent: recent ?? '',
    }))
    .filter((c) => !active || active.has(c.id) || c.pending)
    .map((c) => ({
      ...c,
      balance: String(Number(c.balance) + (pendingByCustomer.get(c.id) ?? 0)),
    }));
  return { people, offline: !active };
}
