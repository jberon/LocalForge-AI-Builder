#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Never inherit an application DB address or any libpq setting (notably
# PGHOSTADDR, which can override a Unix-socket PGHOST).
unset DATABASE_URL
while IFS= read -r key; do
  [[ "$key" == PG* ]] && unset "$key"
done < <(compgen -e)
tmp="$(mktemp -d /tmp/quality-db.XXXXXXXX)"
cluster="$tmp/cluster"
socket="$tmp/socket"
mkdir -m 700 "$socket"
cleanup() {
  pg_ctl -D "$cluster" -m immediate -w stop >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
initdb -D "$cluster" -U quality_runner -A trust --no-instructions >"$tmp/initdb.log"
export PGHOST="$socket" PGPORT=55439 PGUSER=quality_runner PGDATABASE=quality
export DATABASE_URL="postgresql://quality_runner@localhost/quality?host=$socket"
export QUALITY_DB_ISOLATED=1
export QUALITY_DB_RESULT_FILE="$tmp/metrics"
pg_ctl -D "$cluster" -o "-k $socket -c listen_addresses= -p 55439" -l "$tmp/postgres.log" -w start >/dev/null
[[ "$(PGDATABASE=postgres psql -Atqc 'show data_directory')" == "$cluster" ]] || {
  echo "Refusing to use an unexpected PostgreSQL cluster" >&2
  exit 1
}
[[ -z "$(PGDATABASE=postgres psql -Atqc 'show listen_addresses')" ]] || {
  echo "Expected PostgreSQL to use Unix sockets only" >&2
  exit 1
}
createdb quality
./node_modules/.bin/drizzle-kit migrate --config=quality-db.drizzle.config.ts
QUALITY_DB_PHASE=prepare ./node_modules/.bin/vitest run --config vitest.quality-db.config.ts --maxWorkers=1
cat "$QUALITY_DB_RESULT_FILE"
pg_ctl -D "$cluster" -m fast -w stop >/dev/null
pg_ctl -D "$cluster" -o "-k $socket -c listen_addresses= -p 55439" -l "$tmp/postgres.log" -w start >/dev/null
QUALITY_DB_PHASE=verify ./node_modules/.bin/vitest run --config vitest.quality-db.config.ts --maxWorkers=1