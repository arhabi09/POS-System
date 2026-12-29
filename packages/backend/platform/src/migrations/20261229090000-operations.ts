import type { MigrationInterface, QueryRunner } from 'typeorm';

// Hanya kolom yang disetujui. Jangan mengembalikan payload, detail aktivitas, berkas, atau isi job.
const reads = [
  '"authorization".grants',
  'file_storage.files',
  'audit.activity',
  'subscription.events',
  'core.member_outlet_access',
];
const effective = `WITH current_plan AS (SELECT s.*,CASE WHEN status='free' THEN 'Free' WHEN prepaid AND ends<=now() THEN upcoming->>'plan' ELSE plan END AS tier,
 CASE WHEN prepaid AND ends<=now() THEN (upcoming->>'months')::int ELSE months END AS cycle,
 CASE WHEN prepaid AND ends<=now() THEN upcoming->'addons' ELSE packs END AS extras,
 CASE WHEN prepaid AND ends<=now() THEN ends+make_interval(months=>(upcoming->>'months')::int) ELSE coalesce(ends,trial_ends_at) END AS deadline FROM subscription.subscriptions s)`;
const views = {
  users: `SELECT u.id::text,u.created_at,NULL::uuid,jsonb_build_object('Nama',u.full_name,'Email',u.email,'Aktif',u.active,'Toko',(SELECT string_agg(t.name,', ') FROM core.tenant_memberships m JOIN core.tenants t ON t.id=m.tenant_id WHERE m.user_id=u.id),'Login terakhir',(SELECT max(created_at) FROM identity.security_logs l WHERE l.user_id=u.id AND l.event='login'),'Sesi',(SELECT count(*) FROM identity.user_sessions x WHERE x.user_id=u.id AND x.revoked_at IS NULL AND x.expires_at>now())) FROM identity.users u`,
  staff: `SELECT m.id::text,m.joined_at,t.id,jsonb_build_object('Toko',t.name,'Nama',m.display_name,'Email',coalesce(u.email,'Kasir lokal'),'Status',m.status,'Owner',m.is_owner,'Peran',g.roles,'Tambahan',g.allowed,'Ditolak',g.denied,'Outlet',(SELECT string_agg(o.name,', ') FROM core.member_outlet_access a JOIN core.outlets o ON o.id=a.outlet_id WHERE a.membership_id=m.id AND a.tenant_id=m.tenant_id)) FROM core.tenant_memberships m JOIN core.tenants t ON t.id=m.tenant_id LEFT JOIN identity.users u ON u.id=m.user_id LEFT JOIN "authorization".grants g ON g.membership_id=m.id AND g.tenant_id=m.tenant_id`,
  subscriptions: `${effective} SELECT t.id::text,s.started,t.id,jsonb_build_object('Toko',t.name,'Paket',tier,'Siklus',CASE WHEN tier!='Free' THEN cycle END,'Berakhir',CASE WHEN tier!='Free' THEN deadline END,'Otomatis',automatic,'Berikutnya',upcoming->>'plan','Prabayar',prepaid,'Kontrak',contract,'Status',CASE WHEN tier='Free' THEN 'active' WHEN deadline>now() THEN s.status WHEN s.status IN ('cancelled','trialing') THEN 'expired' WHEN deadline+interval '7 days'>now() THEN 'past_due' ELSE 'suspended' END) FROM current_plan s JOIN core.tenants t ON t.id=s.tenant_id`,
  billing: `SELECT i.id::text,i.issued,t.id,jsonb_build_object('Toko',t.name,'Paket',body#>>'{choice,plan}','Tagihan',i.id,'Total',(body->>'total')::bigint,'Status',i.status,'Jatuh tempo',body->>'due','Lunas',paid,'Referensi',reference,'Voucher',body->>'voucher') FROM subscription.invoices i JOIN core.tenants t ON t.id=i.tenant_id`,
  vouchers: `SELECT code,valid_from,NULL::uuid,jsonb_build_object('Kode',code,'Diskon',percent,'Paket',plan,'Min. bulan',min_months,'Terpakai',used,'Kuota',capacity,'Berakhir',valid_to,'Status',CASE WHEN valid_to<=now() THEN 'Berakhir' WHEN used>=capacity THEN 'Habis' WHEN valid_from>now() THEN 'Terjadwal' ELSE 'Aktif' END) FROM subscription.promos`,
  storage: `${effective} SELECT t.id::text,t.created_at,t.id,jsonb_build_object('Toko',t.name,'Paket',tier,'Byte',coalesce(sum(f.size),0),'Berkas',count(f.id),'Tertunda',count(*) FILTER(WHERE f.status='pending')) FROM current_plan s JOIN core.tenants t ON t.id=s.tenant_id LEFT JOIN file_storage.files f ON f.tenant_id=t.id AND f.status IN ('ready','pending') GROUP BY t.id,t.name,t.created_at,tier`,
  activity: `SELECT a.id::text,a.at,t.id,jsonb_build_object('Toko',t.name,'Aksi',a.action,'Pelaku',m.display_name,'Anggota',a.actor) FROM audit.activity a JOIN core.tenants t ON t.id=a.tenant_id LEFT JOIN core.tenant_memberships m ON m.id=a.actor AND m.tenant_id=t.id
 UNION ALL SELECT e.event,e.created,t.id,jsonb_build_object('Toko',t.name,'Aksi',coalesce(e.body->'command'->>'type',e.body->>'action','billing'),'Pelaku',coalesce(e.body->>'actor',e.body->>'admin')) FROM subscription.events e JOIN core.tenants t ON t.id=e.tenant_id WHERE e.body ? 'command' OR e.body ? 'action'`,
  security: `SELECT l.id::text,l.created_at,l.workspace_id,jsonb_build_object('Aksi',l.event,'Akun',coalesce(u.email,l.user_id::text),'Toko',t.name,'Target',l.subject_id) FROM identity.security_logs l LEFT JOIN identity.users u ON u.id=l.user_id LEFT JOIN core.tenants t ON t.id=l.workspace_id`,
  audit: `SELECT l.id::text,l.created_at,l.workspace_id,jsonb_build_object('Aksi',l.event,'Admin',l.user_id,'Toko',t.name,'Target',l.subject_id,'Perubahan',a.summary) FROM identity.security_logs l LEFT JOIN core.tenants t ON t.id=l.workspace_id LEFT JOIN platform.changes a ON a.id=l.id WHERE l.event LIKE 'platform.%'`,
  errors: `SELECT id::text,at,NULL::uuid,jsonb_build_object('Sumber',source,'Jenis',kind,'Request ID',id) FROM platform.faults UNION ALL SELECT last_request,last_at,NULL::uuid,jsonb_build_object('Sumber','API','Jenis',kind,'Request ID',last_request,'Rute',method||' '||route,'Jumlah',count) FROM platform.errors`,
  jobs: `SELECT id::text,coalesce(completed_on,created_on),NULL::uuid,jsonb_build_object('Antrean',name,'Status',state,'Percobaan ulang',retry_count,'Job ID',id) FROM jobs.job WHERE state IN ('failed','retry') OR name='dead-letter'`,
  sync: `SELECT c.id::text,c.received_at,t.id,jsonb_build_object('Toko',t.name,'Perangkat',c.device_id,'Jenis',c.type,'Event ID',c.event_id) FROM sync.conflicts c JOIN core.tenants t ON t.id=c.tenant_id`,
  metrics: `SELECT at::text,at,NULL::uuid,jsonb_build_object('RAM %',memory,'Disk %',disk,'Beban %',load,'Database MB',dbmb) FROM platform.metrics`,
  settings: `SELECT 'settings',changed,NULL::uuid,jsonb_build_object('Retensi hari',days,'Telemetri',clients) FROM platform.settings`,
};
export class Operations1798534800000 implements MigrationInterface {
  async up(r: QueryRunner) {
    for (const table of reads)
      await r.query(
        `CREATE POLICY platform_read ON ${table} FOR SELECT TO CURRENT_USER USING(current_setting('app.platform',true)='on')`,
      );
    await r.query(`
 CREATE TABLE platform.settings(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),days int NOT NULL DEFAULT 14 CHECK(days BETWEEN 1 AND 90),clients boolean NOT NULL DEFAULT true,changed timestamptz NOT NULL DEFAULT now());
 INSERT INTO platform.settings DEFAULT VALUES;
 CREATE TABLE platform.changes(id uuid PRIMARY KEY REFERENCES identity.security_logs(id),summary text NOT NULL);
 CREATE TABLE platform.requests(id uuid PRIMARY KEY,at timestamptz NOT NULL,method text NOT NULL,route text NOT NULL,status int NOT NULL,duration int NOT NULL);
 CREATE INDEX requests_at ON platform.requests(at DESC,id);
 CREATE INDEX login_time ON identity.security_logs(user_id,created_at DESC);
 CREATE INDEX security_time ON identity.security_logs(created_at DESC);
 CREATE TABLE platform.faults(id uuid PRIMARY KEY,at timestamptz DEFAULT now(),source text,kind text);
 CREATE TABLE platform.metrics(at timestamptz PRIMARY KEY,memory int,disk int,load int,dbmb bigint);
 GRANT INSERT ON platform.requests,platform.metrics,platform.faults TO pos_app;
 GRANT SELECT(clients) ON platform.settings TO pos_app;
 CREATE FUNCTION platform.operations(token text,section text,search text,sinceDate date,untilDate date,workspace uuid,skipRows int)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog SET plan_cache_mode=force_custom_plan AS $$
 DECLARE result jsonb; request_key uuid;
 BEGIN
 PERFORM platform.require(token,false);
 PERFORM set_config('app.platform','on',true);
 CASE section
 -- Pilih halaman sebelum membuat JSON. UUID lengkap dicari lewat kunci primer.
 WHEN 'requests' THEN
 IF pg_input_is_valid(search,'uuid') THEN request_key:=search::uuid; END IF;
 WITH hits AS NOT MATERIALIZED (
   SELECT * FROM platform.requests
   WHERE workspace IS NULL
   AND (sinceDate IS NULL OR at>=sinceDate::timestamp AT TIME ZONE 'Asia/Jakarta')
   AND (untilDate IS NULL OR at<(untilDate+1)::timestamp AT TIME ZONE 'Asia/Jakarta')
   AND (search='' OR id=request_key
        OR (request_key IS NULL AND strpos(lower(concat_ws(' ',id,method,route,status,duration)),lower(search))>0))
 ), page AS (SELECT * FROM hits ORDER BY at DESC,id LIMIT 25 OFFSET greatest(skipRows,0))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM hits),'items',coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'at',at,'shop',NULL,'fields',jsonb_build_object('Metode',method,'Rute',route,'HTTP',status,'Durasi ms',duration,'Request ID',id)) ORDER BY at DESC,id),'[]'::jsonb))
 INTO result FROM page;
 ${Object.entries(views)
   .map(
     ([key, sql]) => `WHEN '${key}' THEN
 WITH rows(id,at,shop,fields) AS (${sql}), filtered AS (
 SELECT *, count(*) OVER() AS total FROM rows
 WHERE (workspace IS NULL OR shop=workspace)
 AND (sinceDate IS NULL OR at>=sinceDate::timestamp AT TIME ZONE 'Asia/Jakarta')
 AND (untilDate IS NULL OR at<(untilDate+1)::timestamp AT TIME ZONE 'Asia/Jakarta')
 AND (search='' OR strpos(lower(concat_ws(' ',id,shop,fields::text)),lower(search))>0)
 ORDER BY ${key === 'storage' ? "(fields->>'Byte')::bigint DESC," : ''}at DESC,id LIMIT 25 OFFSET greatest(skipRows,0))
 SELECT jsonb_build_object('total',coalesce(max(total),0),'items',coalesce(jsonb_agg(to_jsonb(filtered)-'total'),'[]'::jsonb)) INTO result FROM filtered;`,
   )
   .join('\n')}
 ELSE RAISE EXCEPTION 'Bagian tidak dikenal'; END CASE;
 PERFORM set_config('app.platform','',true);
 RETURN result; END $$;
 REVOKE ALL ON FUNCTION platform.operations FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION platform.operations TO pos_app;
 `);
    await this.business(r);
    await this.commands(r);
  }
  private async business(r: QueryRunner) {
    await r.query(`
 CREATE FUNCTION platform.business(token text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DECLARE result jsonb; today date:=(now() AT TIME ZONE 'Asia/Jakarta')::date;
 BEGIN
 PERFORM platform.require(token,false);
 PERFORM set_config('app.platform','on',true);
 ${effective}, rated AS (
 SELECT s.*, (status='active' AND deadline>now()) paying, (tier='Free' OR deadline>now() OR (status='active' AND deadline+interval '7 days'>now())) enabled,
 (CASE WHEN tier='Enterprise' THEN contract ELSE (body->'monthly'->>tier)::numeric END)*(100-(body->'discount'->>cycle::text)::numeric)/100+
 (SELECT coalesce(sum(v.value::numeric*(body->'rates'->>v.key)::numeric),0) FROM jsonb_each_text(extras) v) rate
 FROM current_plan s CROSS JOIN subscription.prices),
 days AS (SELECT today-i AS day FROM generate_series(0,29) i),
 daily AS (SELECT (created_at AT TIME ZONE 'Asia/Jakarta')::date AS day,count(*) n FROM core.tenants GROUP BY 1)
 SELECT jsonb_build_object('users',(SELECT count(*) FROM identity.users),'active',count(*) FILTER(WHERE enabled),
 'paid',count(*) FILTER(WHERE paying),'free',count(*) FILTER(WHERE tier='Free'),'trial',count(*) FILTER(WHERE status='trialing' AND deadline>now()),
 'stopped',count(*) FILTER(WHERE NOT enabled OR status='cancelled'),'mrr',round(coalesce(sum(rate) FILTER(WHERE paying),0)),
 'income',(SELECT coalesce(sum((body->>'total')::bigint),0) FROM subscription.invoices WHERE status='paid' AND paid>=date_trunc('month',today::timestamp) AT TIME ZONE 'Asia/Jakarta'),
 'growth',(SELECT jsonb_agg(jsonb_build_object('day',day,'count',coalesce(n,0)) ORDER BY day) FROM days LEFT JOIN daily USING(day))) INTO result FROM rated;
 PERFORM set_config('app.platform','',true); RETURN result; END $$;
 REVOKE ALL ON FUNCTION platform.business FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION platform.business TO pos_app;
 CREATE FUNCTION platform.prune() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DECLARE cutoff timestamptz;
 BEGIN
 SELECT now()-make_interval(days=>days) INTO cutoff FROM platform.settings;
 DELETE FROM platform.requests WHERE at<cutoff;
 DELETE FROM platform.faults WHERE at<cutoff;
 DELETE FROM platform.metrics WHERE at<cutoff;
 END $$;
 REVOKE ALL ON FUNCTION platform.prune FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION platform.prune TO pos_app;
 `);
  }
  private async commands(r: QueryRunner) {
    await r.query(`
 CREATE FUNCTION platform.manage(token text,cmd jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
 DECLARE who uuid; op text:=cmd->>'type'; target uuid:=(cmd->>'id')::uuid; workspace uuid; note text; logid uuid;
 BEGIN
 who:=platform.require(token,false);
 IF op IN ('suspend','restore','logout') THEN
 PERFORM set_config('app.user_id',target::text,true);
 PERFORM 1 FROM identity.users WHERE id=target FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF op!='logout' THEN
 UPDATE identity.users SET active=(op='restore') WHERE id=target AND active=(op='suspend');
 IF NOT FOUND THEN RETURN false; END IF;
 END IF;
 IF op!='restore' THEN
 UPDATE identity.user_sessions SET revoked_at=now() WHERE user_id=target AND revoked_at IS NULL;
 DELETE FROM identity.trusted_devices WHERE user_id=target;
 END IF;
 PERFORM set_config('app.user_id','',true);
 ELSIF op='voucher' THEN
 INSERT INTO subscription.promos(code,percent,valid_from,valid_to,min_months,plan,capacity)
 VALUES(cmd->>'code',(cmd->>'percent')::int,(cmd->>'start')::date::timestamp AT TIME ZONE 'Asia/Jakarta',((cmd->>'end')::date+1)::timestamp AT TIME ZONE 'Asia/Jakarta',(cmd->>'months')::int,cmd->>'plan',(cmd->>'capacity')::int)
 ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN false; END IF;
 note:=concat(cmd->>'code',' · ',cmd->>'percent','%');
 ELSIF op='stop' THEN
 UPDATE subscription.promos SET valid_to=now() WHERE code=cmd->>'code' AND valid_to>now();
 IF NOT FOUND THEN RETURN false; END IF;
 note:=cmd->>'code';
 ELSIF op='settings' THEN
 UPDATE platform.settings SET days=(cmd->>'days')::int,clients=(cmd->>'clients')::boolean,changed=now();
 note:=concat(cmd->>'days',' hari · telemetri ',cmd->>'clients');
 ELSIF op='contract' THEN
 workspace:=target;
 PERFORM set_config('app.tenant_id',target::text,true);
 UPDATE subscription.subscriptions SET contract=(cmd->>'price')::int WHERE tenant_id=target;
 IF NOT FOUND THEN RETURN false; END IF;
 note:=concat('Enterprise · Rp',cmd->>'price');
 ELSIF op='paid' THEN
 workspace:=(cmd->>'shop')::uuid; note:=concat('Invoice ',target);
 ELSE RETURN false; END IF;
 INSERT INTO identity.security_logs(event,user_id,subject_id,workspace_id) VALUES('platform.'||op,who,target,workspace) RETURNING id INTO logid;
 INSERT INTO platform.changes VALUES(logid,coalesce(note,op));
 RETURN true; END $$;
 REVOKE ALL ON FUNCTION platform.manage FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION platform.manage TO pos_app;
 `);
  }
  async down(r: QueryRunner) {
    await r.query(
      'DROP FUNCTION platform.operations,platform.manage,platform.business,platform.prune; DROP INDEX identity.login_time,identity.security_time; DROP TABLE platform.requests,platform.faults,platform.metrics,platform.changes,platform.settings',
    );
    for (const table of reads) await r.query('DROP POLICY platform_read ON ' + table);
  }
}
