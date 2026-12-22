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
    "INSERT INTO accounting.accounts(tenant_id,code,name) VALUES($1,'1106','Barang ditagih belum diterima'),($1,'1107','Deposit pemasok'),($1,'1108','Klaim retur pemasok'),($1,'1109','Nota kredit pemasok'),($1,'2104','Barang diterima belum ditagih'),($1,'5102','Selisih retur pembelian'),($1,'2203','Kelebihan bayar pelanggan'),($1,'2202','Uang muka pelanggan'),($1,'6102','Beban insentif'),($1,'1130','Perantara QRIS dan EDC'),($1,'2201','Deposit pelanggan'),($1,'2102','PPN keluaran'),($1,'4102','Pendapatan layanan') ON CONFLICT DO NOTHING",
    [tid],
  );
  let line = 0;
  for (const l of lines) {
    line += 1;
    if (Number(l.amount) <= 0) continue;
    const rows = await db.query<unknown[]>(
      `INSERT INTO accounting.event_journals(tenant_id,source,line,business_date,debit,credit,amount,kind)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING source`,
      [tid, source, line, businessDate, l.debit, l.credit, l.amount, kind],
    );
    if (!rows.length) {
      const [same] = await db.query<unknown[]>(
        'SELECT 1 FROM accounting.event_journals WHERE tenant_id=$1 AND source=$2 AND line=$3 AND business_date=$4 AND debit=$5 AND credit=$6 AND amount=$7 AND kind=$8',
        [tid, source, line, businessDate, l.debit, l.credit, l.amount, kind],
      );
      if (!same) throw new Error('ID sumber jurnal sudah digunakan.');
    }
  }
  return true;
}
