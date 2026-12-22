#!/usr/bin/env bash
# Run on a disposable, isolated host with encrypted storage, as an unprivileged user.
set -euo pipefail
umask 077
: "${1:?encrypted dump required}" "${BACKUP_IDENTITY:?}" "${PG_BINDIR:?}"
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD PGPASSFILE PGSSLMODE
dir=$(mktemp -d /tmp/pos-drill.XXXXXXXX)
export PGHOST="$dir" PGUSER=postgres PGDATABASE=postgres PGPORT=55489
cleanup() {
  if [[ -f "$dir/data/postmaster.pid" ]]; then
    "$PG_BINDIR/pg_ctl" -D "$dir/data" -m fast -w stop >/dev/null || return 1
  fi
  rm -rf "$dir"
}
trap cleanup EXIT
"$PG_BINDIR/initdb" -U postgres -D "$dir/data" -A trust -E UTF8 --locale=C >/dev/null
"$PG_BINDIR/pg_ctl" -D "$dir/data" -l "$dir/server.log" -o "-c listen_addresses='' -k $dir -p $PGPORT" -w start >/dev/null
psql -Xq -v ON_ERROR_STOP=1 -c 'CREATE ROLE pos_migrator; CREATE ROLE pos_app; CREATE ROLE pos_readonly; CREATE ROLE pos_maintenance;'
age -d -i "$BACKUP_IDENTITY" "$1" | pg_restore --no-acl --no-owner --exit-on-error -d postgres
psql -XAt -v ON_ERROR_STOP=1 -f "$(dirname "$0")/restore-check.sql"
