import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Accounts1797562801000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`

CREATE TABLE identity.users(
 id uuid PRIMARY KEY DEFAULT uuidv7(), email text NOT NULL UNIQUE, full_name text NOT NULL,
 password_hash text NOT NULL, email_verified_at timestamptz NOT NULL DEFAULT now(),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION identity.register_account(address text, display_name text, secret_hash text) RETURNS uuid
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 INSERT INTO identity.users(email,full_name,password_hash) VALUES(address,display_name,secret_hash)
 ON CONFLICT (email) DO NOTHING RETURNING id
$$;
CREATE FUNCTION identity.lookup_account(address text) RETURNS TABLE(id uuid,password_hash text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.id,u.password_hash FROM identity.users u WHERE u.email=address AND u.active
$$;
CREATE FUNCTION identity.profile(uid uuid) RETURNS TABLE(email text,full_name text)
 LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.email,u.full_name FROM identity.users u WHERE u.id=uid AND u.active
$$;
REVOKE ALL ON FUNCTION identity.register_account(text,text,text), identity.lookup_account(text),identity.profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identity.register_account(text,text,text), identity.lookup_account(text),identity.profile(uuid) TO pos_app;
CREATE TABLE identity.user_sessions(
 id uuid PRIMARY KEY DEFAULT uuidv7(), user_id uuid NOT NULL REFERENCES identity.users,
 workspace_id uuid, generation int NOT NULL DEFAULT 0, refresh_hash text NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '30 days',
 revoked_at timestamptz
);
CREATE INDEX ON identity.user_sessions(user_id);
ALTER TABLE identity.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE identity.user_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY own_sessions ON identity.user_sessions USING(user_id=nullif(current_setting('app.user_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON identity.user_sessions TO pos_app;
CREATE TABLE identity.security_logs(id uuid PRIMARY KEY DEFAULT uuidv7(),user_id uuid,workspace_id uuid,
 event text NOT NULL,subject_id uuid,created_at timestamptz NOT NULL DEFAULT now());
GRANT INSERT ON identity.security_logs TO pos_app;
`);
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
DROP TABLE identity.security_logs,identity.user_sessions;
DROP FUNCTION identity.register_account(text,text,text),identity.lookup_account(text),identity.profile(uuid);
DROP TABLE identity.users;`);
  }
}
