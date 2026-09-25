#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

# DB fixture preparation ONLY. Intentionally does not start the app: a reliable
# deny-external-egress sandbox is unavailable in this environment.
unset DATABASE_URL
while IFS= read -r key; do
  [[ "$key" == PG* ]] && unset "$key"
done < <(compgen -e)

tmp="$(mktemp -d /tmp/quality-db.XXXXXXXX)"
cluster="$tmp/cluster"
socket="$tmp/socket"
mkdir -m 700 "$socket" "$tmp/home"
cleanup() {
  pg_ctl -D "$cluster" -m immediate -w stop >/dev/null 2>&1 || true
  rm -rf -- "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

initdb -D "$cluster" -U quality_runner -A trust --no-instructions >"$tmp/initdb.log"
export PGHOST="$socket" PGPORT=55439 PGUSER=quality_runner PGDATABASE=quality
export DATABASE_URL="postgresql://quality_runner@localhost/quality?host=$socket"
export QUALITY_DB_ISOLATED=1 QUALITY_BROWSER_FIXTURE=1
export HOME="$tmp/home" XDG_CONFIG_HOME="$tmp/home/config" XDG_CACHE_HOME="$tmp/home/cache" TMPDIR="$tmp"
export DOTENV_CONFIG_PATH="$tmp/empty.env"
: > "$DOTENV_CONFIG_PATH"
pg_ctl -D "$cluster" -o "-k $socket -c listen_addresses= -p 55439" -l "$tmp/postgres.log" -w start >/dev/null
[[ "$(PGDATABASE=postgres psql -Atqc 'show data_directory')" == "$cluster" ]] || {
  echo "Refusing to use an unexpected PostgreSQL cluster" >&2; exit 1;
}
[[ -z "$(PGDATABASE=postgres psql -Atqc 'show listen_addresses')" ]] || {
  echo "Expected socket-only PostgreSQL" >&2; exit 1;
}
createdb quality
clean_exec() {
  env -i PATH="$PATH" HOME="$HOME" XDG_CONFIG_HOME="$XDG_CONFIG_HOME" \
    XDG_CACHE_HOME="$XDG_CACHE_HOME" TMPDIR="$TMPDIR" \
    PGHOST="$PGHOST" PGPORT="$PGPORT" PGUSER="$PGUSER" PGDATABASE="$PGDATABASE" \
    DATABASE_URL="$DATABASE_URL" QUALITY_DB_ISOLATED=1 QUALITY_BROWSER_FIXTURE=1 \
    DOTENV_CONFIG_PATH="$DOTENV_CONFIG_PATH" "$@"
}
clean_exec ./node_modules/.bin/drizzle-kit migrate --config=quality-db.drizzle.config.ts
clean_exec ./node_modules/.bin/tsx scripts/quality-browser-seed.ts

echo "Fixture DB created inside $tmp. The app was NOT started."
echo "External network isolation is unavailable here; refusing browser-app startup."
echo "Press Ctrl-C to stop PostgreSQL and delete the entire fixture."
while :; do sleep 3600 & wait $! || break; done