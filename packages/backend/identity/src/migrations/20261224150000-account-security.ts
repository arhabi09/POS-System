import type { MigrationInterface, QueryRunner } from 'typeorm';
/** Ganti kata sandi, verifikasi dua langkah, perangkat tepercaya dan waktu PIN dibuat. */
export class AccountSecurity1798124400000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 ALTER TABLE identity.users ADD COLUMN password_changed_at timestamptz;
 CREATE FUNCTION identity.change_password(uid uuid, secret_hash text) RETURNS boolean
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 WITH changed AS (UPDATE identity.users SET password_hash=secret_hash,password_changed_at=now()
 WHERE id=uid AND active RETURNING id) SELECT EXISTS(SELECT FROM changed)
 $$;
 REVOKE ALL ON FUNCTION identity.change_password(uuid,text) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION identity.change_password(uuid,text) TO pos_app;
 CREATE TABLE identity.user_mfa(user_id uuid PRIMARY KEY REFERENCES identity.users,secret bytea NOT NULL,
 confirmed_at timestamptz,last_step bigint NOT NULL DEFAULT 0,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE identity.recovery_codes(user_id uuid REFERENCES identity.users,digest text,used_at timestamptz,
 PRIMARY KEY(user_id,digest));
 CREATE TABLE identity.trusted_devices(user_id uuid REFERENCES identity.users,token_hash text,
 expires_at timestamptz NOT NULL,PRIMARY KEY(user_id,token_hash));`);
    for (const table of ['user_mfa', 'recovery_codes', 'trusted_devices'])
      await r.query(`ALTER TABLE identity.${table} ENABLE ROW LEVEL SECURITY;
 ALTER TABLE identity.${table} FORCE ROW LEVEL SECURITY;
 CREATE POLICY own_${table} ON identity.${table} USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
 GRANT SELECT,INSERT,UPDATE,DELETE ON identity.${table} TO pos_app;`);
    // Baris lama tidak punya waktu pembuatan yang benar, jadi dibiarkan kosong.
    await r.query('ALTER TABLE identity.employee_pins ADD COLUMN changed_at timestamptz');
    await r.query('ALTER TABLE identity.employee_pins ALTER COLUMN changed_at SET DEFAULT now()');
  }
  async down(r: QueryRunner) {
    await r.query(`ALTER TABLE identity.employee_pins DROP COLUMN changed_at;
 DROP TABLE identity.trusted_devices,identity.recovery_codes,identity.user_mfa;
 DROP FUNCTION identity.change_password(uuid,text);
 ALTER TABLE identity.users DROP COLUMN password_changed_at;`);
  }
}
