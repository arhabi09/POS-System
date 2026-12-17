#!/bin/sh
# Pembungkus docker compose untuk layanan lokal. Memakai .env di root jika ada,
# jika tidak memakai nilai default di compose.yaml.
set -eu
root="$(cd "$(dirname "$0")/../.." && pwd)"
set -- -f "$root/infrastructure/docker/compose.yaml" "$@"
if [ -f "$root/.env" ]; then
  set -- --env-file "$root/.env" "$@"
fi
exec docker compose "$@"
