#!/usr/bin/env bash
set -euo pipefail
umask 077
: "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}" "${BACKUP_DIR:?}" "${BACKUP_RECIPIENT:?}"
[[ "$PGHOST" == /* ]] || export PGSSLMODE=verify-full
[[ "$PGDATABASE" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
mkdir -p "$BACKUP_DIR"
tmp=$(mktemp "$BACKUP_DIR/.dump.XXXXXXXX")
trap 'rm -f "$tmp"' EXIT
dest="$BACKUP_DIR/$PGDATABASE-$(date -u +%Y%m%dT%H%M%SZ)-${tmp##*.}.dump.age"
pg_dump --no-password --format=custom --no-owner --no-acl |
  age -r "$BACKUP_RECIPIENT" > "$tmp"
mv "$tmp" "$dest"
printf '%s\n' "$dest"
