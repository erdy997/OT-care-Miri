#!/usr/bin/env bash
# Runs all migrations + seeds + RLS/business-rule tests against a throw-away
# local PostgreSQL cluster. Requires PostgreSQL 15+ binaries (initdb, pg_ctl, psql).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
WORK="$(mktemp -d)"
PORT="${PGPORT_TEST:-55432}"
cleanup() { "$PGBIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT
RUNAS=""
if [ "$(id -u)" = "0" ]; then RUNAS="runuser -u postgres --"; chown -R postgres "$WORK" 2>/dev/null || chmod 777 "$WORK"; fi
$RUNAS "$PGBIN/initdb" -D "$WORK/data" -U postgres -A trust >/dev/null
$RUNAS "$PGBIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null
PSQL=(psql -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q)
"${PSQL[@]}" -f "$HERE/00_supabase_auth_mock.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do echo "▶ migration $(basename "$f")"; "${PSQL[@]}" -f "$f"; done
echo "▶ demo seed"; "${PSQL[@]}" -f "$ROOT/database/seed/demo_fictional_data.sql"
echo "▶ demo seed (re-run, must be idempotent)"; "${PSQL[@]}" -f "$ROOT/database/seed/demo_fictional_data.sql"
echo "▶ tests"; "${PSQL[@]}" -f "$HERE/10_rules_and_rls_tests.sql"
echo "✔ database tests passed"
