import type { EntityManager } from 'typeorm';
export async function initializeAccounts(db: EntityManager, tid: string): Promise<void> {
  await db.query(
    `INSERT INTO accounting.accounts(tenant_id,code,name) VALUES
 ($1,'1101','Kas'),($1,'1102','Bank'),($1,'1103','Piutang usaha'),($1,'1104','Persediaan'),
 ($1,'2101','Utang usaha'),($1,'2102','PPN keluaran'),($1,'3101','Modal pemilik'),($1,'4101','Penjualan'),($1,'4102','Pendapatan layanan'),
 ($1,'5101','Harga pokok penjualan'),($1,'6101','Beban operasional')`,
    [tid],
  );
}
