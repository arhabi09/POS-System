import type { EntityManager } from 'typeorm';
export async function initializeLocations(
  db: EntityManager,
  tid: string,
  warehouse: string,
): Promise<void> {
  await db.query(
    "INSERT INTO inventory.locations VALUES($1,$2,'store','Toko'),($1,$2,'warehouse','Gudang')",
    [tid, warehouse],
  );
}
