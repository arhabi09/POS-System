import type { EntityManager, MigrationInterface, QueryRunner } from 'typeorm';

export class Customers1797562824000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`CREATE TABLE customer.customers(
 tenant_id uuid,id uuid,name text NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 phone text CHECK(phone ~ '^628[0-9]{7,12}$'),credit_limit numeric(15,0) NOT NULL DEFAULT 500000 CHECK(credit_limit>=0),
 created_by uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),deleted_at timestamptz,
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,created_by) REFERENCES core.tenant_memberships);
 CREATE INDEX idx_customers_phone ON customer.customers(tenant_id,phone) WHERE deleted_at IS NULL;
 CREATE TABLE customer.limit_changes(tenant_id uuid,id uuid DEFAULT uuidv7(),customer_id uuid NOT NULL,
 actor uuid NOT NULL,previous numeric(15,0) NOT NULL,current_limit numeric(15,0) NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,customer_id) REFERENCES customer.customers,
 FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);`);
    for (const table of ['customers', 'limit_changes'])
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['customer.' + table]);
    await r.query(
      'REVOKE DELETE ON customer.customers FROM pos_app; REVOKE UPDATE,DELETE ON customer.limit_changes FROM pos_app',
    );
  }
  async down(r: QueryRunner) {
    await r.query('DROP TABLE customer.limit_changes,customer.customers');
  }
}
export function normalizePhone(phone?: string) {
  if (!phone?.trim()) return null;
  const value = phone.replace(/[ ()-]/g, '').replace(/^(?:0|\+62)/, '62');
  if (!/^628\d{7,12}$/.test(value)) throw new RangeError('Nomor HP tidak valid.');
  return value;
}
export async function addCustomer(
  db: EntityManager,
  tid: string,
  mid: string,
  input: { id: string; name: string; phone?: string | undefined },
) {
  const phone = normalizePhone(input.phone);
  await db.query(
    'INSERT INTO customer.customers(tenant_id,id,name,phone,created_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
    [tid, input.id, input.name.trim(), phone, mid],
  );
  const [match] = await db.query<unknown[]>(
    'SELECT 1 FROM customer.customers WHERE tenant_id=$1 AND id=$2 AND name=$3 AND phone IS NOT DISTINCT FROM $4 AND deleted_at IS NULL',
    [tid, input.id, input.name.trim(), phone],
  );
  return !!match;
}
export async function lockCustomer(db: EntityManager, tid: string, id: string) {
  const [row] = await db.query<{ limit: string }[]>(
    'SELECT credit_limit::text "limit" FROM customer.customers WHERE tenant_id=$1 AND id=$2 AND deleted_at IS NULL FOR UPDATE',
    [tid, id],
  );
  return row;
}
export async function changeLimit(
  db: EntityManager,
  tid: string,
  mid: string,
  id: string,
  amount: string,
) {
  const row = await lockCustomer(db, tid, id);
  if (!row) return false;
  if (row.limit !== amount) {
    await db.query(
      'INSERT INTO customer.limit_changes(tenant_id,customer_id,actor,previous,current_limit) VALUES($1,$2,$3,$4,$5)',
      [tid, id, mid, row.limit, amount],
    );
    await db.query('UPDATE customer.customers SET credit_limit=$3 WHERE tenant_id=$1 AND id=$2', [
      tid,
      id,
      amount,
    ]);
  }
  return true;
}
export async function archiveCustomer(
  db: EntityManager,
  tid: string,
  id: string,
  hasDebt: () => Promise<boolean>,
) {
  if (!(await lockCustomer(db, tid, id)) || (await hasDebt())) return false;
  await db.query(
    "UPDATE customer.customers SET name='Pelanggan anonim',phone=NULL,deleted_at=now() WHERE tenant_id=$1 AND id=$2",
    [tid, id],
  );
  return true;
}
export async function customers(db: EntityManager, tid: string, search: string) {
  return db.query<
    { id: string; name: string; phone: string | null; limit: string; duplicate: boolean }[]
  >(
    `SELECT * FROM
 (SELECT id,name,phone,credit_limit::text "limit",phone IS NOT NULL AND count(*) OVER(PARTITION BY phone)>1 AS duplicate
 FROM customer.customers WHERE tenant_id=$1 AND deleted_at IS NULL) c
 WHERE strpos(lower(name),lower($2))>0 OR strpos(phone,$2)>0 ORDER BY name,id`,
    [tid, search],
  );
}
