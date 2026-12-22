import { periodOpen, mapping, valid } from './posting.js';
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
  outlet: string,
  adjust = false,
): Promise<boolean> {
  await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,76))', [tid + source]);
  const input = lines.map((l, i) => ({ ...l, line: i + 1 })).filter((l) => Number(l.amount) > 0);
  const existing = await db.query<{ same: boolean }[]>(
    `SELECT kind=$3 AND business_date=$4 AND (outlet_id IS NULL OR outlet_id=$5) AND EXISTS(SELECT 1 FROM jsonb_to_recordset($6::jsonb) AS x(line int,debit text,credit text,amount numeric) WHERE x.line=j.line AND x.debit=coalesce(j.original_debit,j.debit) AND x.credit=coalesce(j.original_credit,j.credit) AND x.amount=j.amount) same FROM accounting.event_journals j WHERE tenant_id=$1 AND source=$2`,
    [tid, source, kind, businessDate, outlet, JSON.stringify(input)],
  );
  if (existing.length) {
    valid(
      existing.length === input.length && existing.every((x) => x.same),
      'ID sumber jurnal sudah digunakan.',
    );
    return true;
  }
  if (!(await periodOpen(db, tid, businessDate, adjust))) return false;
  // Tenant lama dibuat sebelum akun ini ada di templat.
  await db.query(
    "INSERT INTO accounting.accounts(tenant_id,code,name) VALUES($1,'2105','Akrual overhead produksi'),($1,'1106','Barang ditagih belum diterima'),($1,'1107','Deposit pemasok'),($1,'1108','Klaim retur pemasok'),($1,'1109','Nota kredit pemasok'),($1,'2104','Barang diterima belum ditagih'),($1,'5102','Selisih retur pembelian'),($1,'2203','Kelebihan bayar pelanggan'),($1,'2202','Uang muka pelanggan'),($1,'6102','Beban insentif'),($1,'6230','Selisih kas'),($1,'1130','Perantara QRIS dan EDC'),($1,'2201','Deposit pelanggan'),($1,'2102','PPN keluaran'),($1,'4102','Pendapatan layanan') ON CONFLICT DO NOTHING",
    [tid],
  );
  const map = await mapping(db, outlet, kind);
  for (const l of input) {
    const debit = map.code(l.debit),
      credit = map.code(l.credit);
    valid(debit !== credit, 'Akun debit dan kredit harus berbeda.');
    await db.query(
      'INSERT INTO accounting.event_journals(tenant_id,source,line,business_date,debit,credit,amount,kind,outlet_id,original_debit,original_credit,version) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
      [
        tid,
        source,
        l.line,
        businessDate,
        debit,
        credit,
        l.amount,
        kind,
        outlet,
        l.debit,
        l.credit,
        map.version,
      ],
    );
  }
  return true;
}
