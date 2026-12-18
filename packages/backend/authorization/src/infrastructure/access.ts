import type { EntityManager } from 'typeorm';
import { effectivePermissions, type Grants } from '../permissions.js';

export async function grantRoles(
  db: EntityManager,
  tid: string,
  mid: string,
  roles: string[],
  allowed: string[] = [],
  denied: string[] = [],
) {
  await db.query(
    `INSERT INTO "authorization".grants(tenant_id,membership_id,roles,allowed,denied) VALUES($1,$2,$3,$4,$5)
 ON CONFLICT(tenant_id,membership_id) DO UPDATE SET roles=excluded.roles,allowed=excluded.allowed,denied=excluded.denied`,
    [tid, mid, roles, allowed, denied],
  );
}
export async function membershipAccess(db: EntityManager, uid: string) {
  const [member] = await db.query<
    (Grants & { mid: string; is_primary_owner: boolean; outletNames: string[] })[]
  >(
    `
 SELECT m.id mid,m.is_owner,m.is_primary_owner,g.roles,g.allowed,g.denied,
 ARRAY(SELECT a.outlet_id FROM core.member_outlet_access a WHERE a.membership_id=m.id ORDER BY a.outlet_id) outlets,
 ARRAY(SELECT o.name FROM core.member_outlet_access a JOIN core.outlets o ON o.id=a.outlet_id WHERE a.membership_id=m.id ORDER BY a.outlet_id) "outletNames"
 FROM core.tenant_memberships m JOIN "authorization".grants g ON g.membership_id=m.id
 WHERE m.user_id=$1 AND m.status='active' FOR SHARE OF m,g`,
    [uid],
  );
  if (!member) return null;
  return member;
}
export { effectivePermissions as evaluateAccess };
