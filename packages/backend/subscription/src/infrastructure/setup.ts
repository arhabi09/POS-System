import type { EntityManager } from 'typeorm';
export async function startTrial(db: EntityManager, tid: string, plan: string): Promise<void> {
  await db.query('INSERT INTO subscription.subscriptions(tenant_id,plan) VALUES($1,$2)', [
    tid,
    plan,
  ]);
}
export async function subscription(db: EntityManager) {
  const [row] = await db.query<{ plan: string; enabled: boolean }[]>(
    "SELECT plan,status='active' OR (status='trialing' AND trial_ends_at>now()) AS enabled FROM subscription.subscriptions FOR SHARE",
  );
  return row;
}
