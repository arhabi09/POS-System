import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Tabel tenant yang metadatanya boleh dibaca fungsi konsol. Transaksi sengaja tidak ada di sini. */
const readable = [
  'core.tenants',
  'core.tenant_memberships',
  'core.outlets',
  'core.registers',
  'identity.devices',
  'identity.user_sessions',
  'sync.device_status',
  'sync.conflicts',
  'subscription.subscriptions',
  'subscription.invoices',
  'catalog.products',
];

/** Konsol pemantauan platform: akun pengelola, sesi, catatan error dan detak worker. */
export class PlatformConsole1798146000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE SCHEMA platform;
 GRANT USAGE ON SCHEMA platform TO pos_app;
 CREATE TABLE platform.admins(id uuid PRIMARY KEY DEFAULT uuidv7(),email text NOT NULL UNIQUE,name text NOT NULL,
 password_hash text NOT NULL,password_issued_at timestamptz NOT NULL DEFAULT now(),mfa_secret bytea,
 mfa_confirmed_at timestamptz,last_step bigint NOT NULL DEFAULT 0,active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now());
 GRANT SELECT,UPDATE(mfa_secret,mfa_confirmed_at,last_step) ON platform.admins TO pos_app;
 CREATE TABLE platform.sessions(id uuid PRIMARY KEY DEFAULT uuidv7(),admin_id uuid NOT NULL REFERENCES platform.admins,
 token_hash bytea NOT NULL UNIQUE,issued_at timestamptz NOT NULL DEFAULT now(),seen_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '8 hours',revoked_at timestamptz);
 GRANT INSERT(admin_id,token_hash) ON platform.sessions TO pos_app;
 CREATE TABLE platform.errors(day date,method text,route text,kind text,count int NOT NULL DEFAULT 1,
 last_at timestamptz NOT NULL DEFAULT now(),last_request text NOT NULL,PRIMARY KEY(day,method,route,kind));
 GRANT SELECT,INSERT,UPDATE,DELETE ON platform.errors TO pos_app;
 CREATE TABLE platform.heartbeats(name text PRIMARY KEY,at timestamptz NOT NULL DEFAULT now());
 GRANT SELECT,INSERT,UPDATE ON platform.heartbeats TO pos_app;

 CREATE FUNCTION platform.require(token text,touch boolean) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DECLARE who uuid;
 BEGIN
 UPDATE platform.sessions s SET seen_at=CASE WHEN touch THEN now() ELSE s.seen_at END FROM platform.admins a
 WHERE s.token_hash=sha256(convert_to(token,'UTF8')) AND s.revoked_at IS NULL AND s.expires_at>now()
 AND s.seen_at>now()-interval '30 minutes' AND a.id=s.admin_id AND a.active RETURNING a.id INTO who;
 IF who IS NULL THEN RAISE EXCEPTION 'sesi pengelola tidak berlaku' USING ERRCODE='28000'; END IF;
 RETURN who;
 END $$;
 CREATE FUNCTION platform.sign_out(token text) RETURNS void
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE platform.sessions SET revoked_at=now() WHERE token_hash=sha256(convert_to(token,'UTF8')) AND revoked_at IS NULL
 $$;`);
    // Kebijakan hanya berlaku bagi pemilik fungsi, jadi pos_app tetap terikat isolasi tenant.
    for (const table of readable)
      await r.query(`CREATE POLICY platform_read ON ${table} FOR SELECT TO CURRENT_USER
 USING(current_setting('app.platform',true)='on')`);
    await r.query(`
 CREATE FUNCTION platform.shops(token text,only_shop uuid) RETURNS TABLE(id uuid,name text,business_type text,created_at timestamptz,
 owner_name text,owner_email text,plan text,subscription_status text,deadline timestamptz,packs jsonb,
 outlets int,staff int,devices int,products int,last_active timestamptz,pending int,failed int,conflicts int,invoice_due timestamptz)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
 BEGIN
 PERFORM platform.require(token,false);
 PERFORM set_config('app.platform','on',true);
 RETURN QUERY
 WITH members AS (SELECT m.tenant_id t,count(*) FILTER(WHERE m.status='active' AND NOT m.is_owner)::int n
 FROM core.tenant_memberships m WHERE only_shop IS NULL OR m.tenant_id=only_shop GROUP BY 1),
 stores AS (SELECT o.tenant_id t,count(*)::int n FROM core.outlets o WHERE only_shop IS NULL OR o.tenant_id=only_shop GROUP BY 1),
 goods AS (SELECT p.tenant_id t,count(*)::int n FROM catalog.products p
 WHERE only_shop IS NULL OR p.tenant_id=only_shop GROUP BY 1),
 tills AS (SELECT d.tenant_id t,count(*)::int n,max(s.reported_at) at,coalesce(sum(s.pending),0)::int pending,
 coalesce(sum(s.failed),0)::int failed FROM identity.devices d
 LEFT JOIN sync.device_status s ON s.tenant_id=d.tenant_id AND s.device_id=d.id
 WHERE d.revoked_at IS NULL AND (only_shop IS NULL OR d.tenant_id=only_shop) GROUP BY 1),
 logins AS (SELECT u.workspace_id t,max(u.issued_at) at FROM identity.user_sessions u
 WHERE only_shop IS NULL OR u.workspace_id=only_shop GROUP BY 1),
 clashes AS (SELECT c.tenant_id t,count(*)::int n FROM sync.conflicts c
 WHERE c.received_at>now()-interval '7 days' AND (only_shop IS NULL OR c.tenant_id=only_shop) GROUP BY 1)
 SELECT t.id,t.name,t.business_type,t.created_at,
 CASE WHEN only_shop IS NOT NULL THEN u.full_name END,CASE WHEN only_shop IS NOT NULL THEN u.email END,
 CASE WHEN x.lapsed THEN b.upcoming->>'plan' ELSE b.plan END,b.status,
 CASE WHEN x.lapsed THEN b.ends+make_interval(months=>(b.upcoming->>'months')::int) ELSE coalesce(b.ends,b.trial_ends_at) END,
 CASE WHEN x.lapsed THEN b.upcoming->'addons' ELSE b.packs END,
 coalesce(stores.n,0),coalesce(members.n,0),coalesce(tills.n,0),coalesce(goods.n,0),greatest(tills.at,logins.at),
 coalesce(tills.pending,0),coalesce(tills.failed,0),coalesce(clashes.n,0),i.issued
 FROM core.tenants t JOIN subscription.subscriptions b ON b.tenant_id=t.id
 CROSS JOIN LATERAL (SELECT b.prepaid AND b.ends<=now() AND b.upcoming IS NOT NULL AS lapsed) x
 LEFT JOIN core.tenant_memberships o ON o.tenant_id=t.id AND o.is_primary_owner
 LEFT JOIN identity.users u ON u.id=o.user_id
 LEFT JOIN members ON members.t=t.id LEFT JOIN stores ON stores.t=t.id LEFT JOIN goods ON goods.t=t.id
 LEFT JOIN tills ON tills.t=t.id LEFT JOIN logins ON logins.t=t.id LEFT JOIN clashes ON clashes.t=t.id
 LEFT JOIN subscription.invoices i ON i.tenant_id=t.id AND i.status='open'
 WHERE only_shop IS NULL OR t.id=only_shop ORDER BY t.created_at DESC;
 PERFORM set_config('app.platform','',true);
 END $$;
 CREATE FUNCTION platform.devices(token text,only_shop uuid) RETURNS TABLE(id uuid,shop uuid,shop_name text,outlet text,register text,
 registered_at timestamptz,app_version text,pending int,failed int,last_sync timestamptz,reported_at timestamptz,clock_skew boolean,conflicts int)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
 BEGIN
 PERFORM platform.require(token,false);
 PERFORM set_config('app.platform','on',true);
 RETURN QUERY
 SELECT d.id,t.id,t.name,o.name,g.name,uuid_extract_timestamp(d.id),s.app_version,coalesce(s.pending,0),coalesce(s.failed,0),
 s.last_sync,s.reported_at,coalesce(abs(extract(epoch FROM s.device_time-s.reported_at))>300,false),
 (SELECT count(*)::int FROM sync.conflicts c WHERE c.tenant_id=d.tenant_id AND c.device_id=d.id AND c.received_at>now()-interval '7 days')
 FROM identity.devices d JOIN core.tenants t ON t.id=d.tenant_id
 JOIN core.outlets o ON o.tenant_id=d.tenant_id AND o.id=d.outlet_id
 JOIN core.registers g ON g.tenant_id=d.tenant_id AND g.outlet_id=d.outlet_id AND g.id=d.register_id
 LEFT JOIN sync.device_status s ON s.tenant_id=d.tenant_id AND s.device_id=d.id
 WHERE d.revoked_at IS NULL AND (only_shop IS NULL OR d.tenant_id=only_shop) ORDER BY s.reported_at NULLS FIRST,d.id;
 PERFORM set_config('app.platform','',true);
 END $$;
 REVOKE ALL ON FUNCTION platform.require(text,boolean),platform.sign_out(text),platform.shops(text,uuid),platform.devices(text,uuid) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION platform.require(text,boolean),platform.sign_out(text),platform.shops(text,uuid),platform.devices(text,uuid) TO pos_app;`);
  }
  async down(r: QueryRunner) {
    for (const table of readable) await r.query(`DROP POLICY platform_read ON ${table}`);
    await r.query(`DROP FUNCTION platform.devices(text,uuid),platform.shops(text,uuid),platform.sign_out(text),platform.require(text,boolean);
 DROP TABLE platform.heartbeats,platform.errors,platform.sessions,platform.admins;
 DROP SCHEMA platform;`);
  }
}
