import type { EntityManager } from 'typeorm';

export async function selectTenant(db: EntityManager, id: string): Promise<void> {
  await db.query("SELECT set_config('app.tenant_id',$1::uuid::text,true)", [id]);
}
export async function directory(db: EntityManager): Promise<{ id: string; name: string }[]> {
  const ids = await db.query<{ id: string }[]>(
    'SELECT workspace_id as id FROM core.directory ORDER BY workspace_id',
  );
  const result: { id: string; name: string }[] = [];
  for (const { id } of ids) {
    await selectTenant(db, id);
    const [item] = await db.query<
      { id: string; name: string }[]
    >(`SELECT t.id,t.name FROM core.tenants t JOIN core.tenant_memberships m ON m.tenant_id=t.id
 WHERE m.user_id=current_setting('app.user_id')::uuid AND m.status='active' AND t.status='active'`);
    if (item) result.push(item);
  }
  await db.query("SELECT set_config('app.tenant_id','',true)");
  return result;
}
export async function addMember(
  db: EntityManager,
  uid: string,
  tid: string,
  displayName: string,
  outlet: string,
  primary: boolean,
  requestId: string,
): Promise<string> {
  await db.query('INSERT INTO core.directory(user_id,workspace_id,request_id) VALUES($1,$2,$3)', [
    uid,
    tid,
    requestId,
  ]);
  const [member] = await db.query<{ id: string }[]>(
    `INSERT INTO core.tenant_memberships(tenant_id,user_id,display_name,is_owner,is_primary_owner)
 VALUES($1,$2,$3,$4,$4) RETURNING id`,
    [tid, uid, displayName, primary],
  );
  if (!member) throw new Error('Membership gagal dibuat.');
  await db.query('INSERT INTO core.member_outlet_access VALUES($1,$2,$3)', [
    tid,
    member.id,
    outlet,
  ]);
  return member.id;
}
export async function createWorkspace(
  db: EntityManager,
  id: string,
  input: { name: string; businessType: string; outlet: string },
) {
  await selectTenant(db, id);
  await db.query('INSERT INTO core.tenants(id,name,business_type) VALUES($1,$2,$3)', [
    id,
    input.name,
    input.businessType,
  ]);
  await db.query('INSERT INTO core.tenant_settings(tenant_id) VALUES($1)', [id]);
  return addOutlet(db, id, input.outlet, true);
}
export async function addOutlet(db: EntityManager, id: string, name: string, primary = false) {
  const [outlet] = await db.query<{ id: string }[]>(
    'INSERT INTO core.outlets(tenant_id,name,is_primary) VALUES($1,$2,$3) RETURNING id',
    [id, name, primary],
  );
  if (!outlet) throw new Error('Outlet gagal dibuat.');
  const [warehouse] = await db.query<{ id: string }[]>(
    "INSERT INTO core.warehouses(tenant_id,outlet_id,name) VALUES($1,$2,'Gudang utama') RETURNING id",
    [id, outlet.id],
  );
  if (!warehouse) throw new Error('Gudang gagal dibuat.');
  return { outlet: outlet.id, warehouse: warehouse.id };
}
