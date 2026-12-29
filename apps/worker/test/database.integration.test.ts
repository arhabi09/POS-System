import { RequestContextStore, TransactionContext } from '@pos/backend-shared-kernel';
import { TenantUnitOfWork } from '@pos/backend-shared-kernel/database';
import { DataSource, type EntityManager } from 'typeorm';
import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { resolve } from 'node:path';
import { Wait } from 'testcontainers';
import { adminId, disableAdmin, issueAdmin } from '../src/admin.js';
import { checkIsolation, migrate } from '../src/migrate.js';
import { installJobsSchema } from '../src/jobs/install-schema.js';

const initDir = resolve(import.meta.dirname, '../../../infrastructure/docker/postgres/init');
const a = '00000000-0000-7000-8000-000000000001';
const b = '00000000-0000-7000-8000-000000000002';
const requests = new RequestContextStore();
const transactions = new TransactionContext<EntityManager>();
function tenant<T>(tenantId: string, work: () => Promise<T>) {
  return requests.run(
    {
      tenantId,
      requestId: 'test',
      correlationId: 'test',
      actorType: 'system',
      timezone: 'Asia/Jakarta',
      businessDate: '2026-12-18',
    },
    work,
  );
}
function manager() {
  const active = transactions.current();
  if (!active) throw new Error('Transaksi tidak tersedia');
  return active;
}
describe('Fondasi PostgreSQL', () => {
  let postgres: StartedPostgreSqlContainer;
  let url: string;
  let owner: DataSource;
  let app: DataSource;
  let readonly: DataSource;
  let maintenance: DataSource;
  let unit: TenantUnitOfWork;
  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:18-alpine')
      .withDatabase('pos')
      .withUsername('postgres')
      .withPassword('postgres')
      .withEnvironment({
        POS_APP_PASSWORD: 'pos_app_local',
        POS_MIGRATOR_PASSWORD: 'pos_migrator_local',
        POS_READONLY_PASSWORD: 'pos_readonly_local',
        POS_MAINTENANCE_PASSWORD: 'pos_maintenance_local',
      })
      .withBindMounts([{ source: initDir, target: '/docker-entrypoint-initdb.d', mode: 'ro' }])
      .withWaitStrategy(Wait.forLogMessage(/database system is ready to accept connections/, 2))
      .start();
    const hostPort = `${postgres.getHost()}:${String(postgres.getPort())}`;
    const connection = (role: string) => `postgres://pos_${role}:pos_${role}_local@${hostPort}/pos`;
    url = connection('migrator');
    const open = (role: string) =>
      new DataSource({
        type: 'postgres',
        url: connection(role),
        poolSize: 1,
        synchronize: false,
      }).initialize();
    owner = await open('migrator');
    app = await open('app');
    readonly = await open('readonly');
    maintenance = await open('maintenance');
    unit = new TenantUnitOfWork(app);
    await migrate(url, 'migrate', 'test');
    await migrate(url, 'rollback', 'test');
    await installJobsSchema(url);
    await migrate(url, 'migrate', 'test');
    await migrate(url, 'migrate', 'test');
    await migrate(url, 'seed', 'test');
    await checkIsolation(owner);
    await owner.query(
      'CREATE TABLE catalog.probe(tenant_id uuid NOT NULL,sku text,PRIMARY KEY(tenant_id,sku))',
    );
    await expect(checkIsolation(owner)).rejects.toThrow('catalog.probe');
    await owner.query("SELECT shared_kernel.enable_tenant_rls('catalog.probe')");
    await checkIsolation(owner);
    for (const id of [a, b])
      await tenant(id, () =>
        unit.run(() =>
          manager().query<unknown>("INSERT INTO catalog.probe VALUES($1,'ABC')", [id]),
        ),
      );
  });
  afterAll(async () => {
    for (const db of [owner, app, readonly, maintenance]) if (db.isInitialized) await db.destroy();
    await postgres.stop();
  });
  it('membatasi role dan migrasi', async () => {
    await expect(migrate(url, 'rollback', 'production')).rejects.toThrow('Rollback');
    expect(
      await owner.query(
        "SELECT count(*)::int AS n FROM pg_namespace WHERE nspowner=current_user::regrole AND nspname <> 'jobs'",
      ),
    ).toEqual([{ n: 23 }]);
    await expect(app.query('CREATE TABLE catalog.bad(id int)')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(app.query('SELECT * FROM shared_kernel.migrations')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(maintenance.query('SELECT * FROM catalog.probe')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(readonly.query('DELETE FROM catalog.probe')).rejects.toMatchObject({
      code: '42501',
    });
    expect(await readonly.query('SELECT * FROM catalog.probe')).toEqual([]);
    expect(await owner.query('SELECT * FROM catalog.probe')).toEqual([]);
    await owner.query('CREATE TABLE jobs.future(id serial)');
    await app.query('INSERT INTO jobs.future DEFAULT VALUES');
  });
  it('menerbitkan dan mematikan akun pengelola platform hanya lewat migrator', async () => {
    await expect(issueAdmin(url, 'bukan-email', 'Rani')).rejects.toThrow(/Gunakan/);
    const first = await issueAdmin(url, 'Rani@Example.com', 'Rani');
    await expect(issueAdmin(url, 'lain@example.com', 'Lain')).rejects.toThrow(/akun kedua/);
    await owner.query("UPDATE platform.admins SET mfa_confirmed_at=now(),mfa_secret='x'");
    await owner.query(
      "INSERT INTO platform.sessions(admin_id,token_hash) SELECT id,'t' FROM platform.admins",
    );
    const id = await adminId(url, 'RANI@example.com');
    expect(id).toBeTruthy();
    const second = await issueAdmin(url, 'rani@example.com', 'Rani');
    expect(second).not.toBe(first);
    await expect(
      owner.query(
        'SELECT a.email,a.mfa_confirmed_at,s.revoked_at IS NOT NULL revoked FROM platform.admins a JOIN platform.sessions s ON s.admin_id=a.id',
      ),
    ).resolves.toEqual([{ email: 'rani@example.com', mfa_confirmed_at: null, revoked: true }]);
    await expect(disableAdmin(url, 'rani@example.com')).resolves.toBe(true);
    await expect(adminId(url, 'rani@example.com')).resolves.toBeUndefined();
    await expect(issueAdmin(url, 'lain@example.com', 'Lain')).rejects.toThrow(/akun kedua/);
    await expect(disableAdmin(url, 'lain@example.com')).resolves.toBe(false);
    await expect(app.query('DELETE FROM platform.admins')).rejects.toThrow(/permission denied/);
  });
  it('memakai ulang satu koneksi tanpa mewariskan tenant', async () => {
    for (const id of [a, b]) {
      await tenant(id, () =>
        unit.run(async () => {
          expect(
            await manager().query("SELECT tenant_id FROM catalog.probe WHERE sku='ABC'"),
          ).toEqual([{ tenant_id: id }]);
          expect(await unit.run(() => Promise.resolve(manager()))).toBe(manager());
          await expect(
            tenant(id === a ? b : a, () => unit.run(() => Promise.resolve(manager()))),
          ).rejects.toThrow('tenant');
        }),
      );
      expect(await app.query('SELECT * FROM catalog.probe')).toEqual([]);
    }
    await expect(app.query("INSERT INTO catalog.probe VALUES($1,'X')", [a])).rejects.toMatchObject({
      code: '42501',
    });
    await expect(unit.run(() => Promise.resolve(manager()))).rejects.toThrow();
  });
  it('menolak akses lintas tenant dan membatalkan perubahan saat gagal', async () => {
    await tenant(b, () =>
      unit.run(async () => {
        expect(
          await manager().query("UPDATE catalog.probe SET sku='Y' WHERE tenant_id=$1 RETURNING *", [
            a,
          ]),
        ).toEqual([[], 0]);
        expect(
          await manager().query('DELETE FROM catalog.probe WHERE tenant_id=$1 RETURNING *', [a]),
        ).toEqual([[], 0]);
      }),
    );
    for (const sql of [
      "INSERT INTO catalog.probe VALUES($1,'X')",
      "UPDATE catalog.probe SET tenant_id=$1,sku='X'",
    ]) {
      await expect(
        tenant(b, () =>
          unit.run(async () => {
            await manager().query("INSERT INTO catalog.probe VALUES($1,'rollback')", [b]);
            await manager().query(sql, [a]);
          }),
        ),
      ).rejects.toMatchObject({ code: '42501' });
      expect(await app.query('SELECT * FROM catalog.probe')).toEqual([]);
    }
    await tenant(b, () =>
      unit.run(async () => {
        expect(await manager().query('SELECT sku FROM catalog.probe')).toEqual([{ sku: 'ABC' }]);
      }),
    );
  });
});
