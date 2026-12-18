import type { EntityManager } from 'typeorm';

export type JournalLine = { debit: string; credit: string; amount: string };

/**
 * Posting jurnal untuk satu peristiwa sumber. Mengembalikan false bila tanggal bisnis berada di
 * periode tertutup. Pengiriman ulang dengan sumber sama tidak membuat jurnal kedua.
 */
export async function postEventJournal(
  db: EntityManager,
  tid: string,
  source: string,
  businessDate: string,
  kind: string,
  lines: JournalLine[],
): Promise<boolean> {
  const [closed] = await db.query<unknown[]>(
    'SELECT 1 FROM accounting.closed_periods WHERE $1::date BETWEEN starts AND ends LIMIT 1',
    [businessDate],
  );
  if (closed) return false;
  // Tenant lama dibuat sebelum akun ini ada di templat.
  await db.query(
    "INSERT INTO accounting.accounts(tenant_id,code,name) VALUES($1,'2102','PPN keluaran'),($1,'4102','Pendapatan layanan') ON CONFLICT DO NOTHING",
    [tid],
  );
  let line = 0;
  for (const l of lines) {
    line += 1;
    if (Number(l.amount) <= 0) continue;
    await db.query(
      `INSERT INTO accounting.event_journals(tenant_id,source,line,business_date,debit,credit,amount,kind)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
      [tid, source, line, businessDate, l.debit, l.credit, l.amount, kind],
    );
  }
  return true;
}
