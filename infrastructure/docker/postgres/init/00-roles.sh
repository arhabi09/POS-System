#!/bin/sh
# Role database sesuai TDD 03 dan TDD 04. Hanya dijalankan saat volume Postgres pertama kali dibuat.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v migrator_pw="$POS_MIGRATOR_PASSWORD" \
  -v app_pw="$POS_APP_PASSWORD" \
  -v readonly_pw="$POS_READONLY_PASSWORD" \
  -v maintenance_pw="$POS_MAINTENANCE_PASSWORD" \
  -v db="$POSTGRES_DB" <<'SQL'
CREATE ROLE pos_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'migrator_pw';
CREATE ROLE pos_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'app_pw';
CREATE ROLE pos_readonly LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'readonly_pw';
CREATE ROLE pos_maintenance LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'maintenance_pw';

-- Hanya pos_migrator yang membuat schema. Hak per schema diberikan oleh migrasi.
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO pos_migrator, pos_app, pos_readonly, pos_maintenance;
GRANT CREATE ON DATABASE :"db" TO pos_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
SQL
