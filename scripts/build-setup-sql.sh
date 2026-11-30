#!/usr/bin/env bash
# Concatenates all migrations into database/setup_all.sql for pasting into
# the Supabase SQL Editor in one go.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/database/setup_all.sql"
{
  echo "-- OT CARE – Hospital Miri: complete database setup (generated from supabase/migrations)."
  echo "-- Run once in Supabase Dashboard > SQL Editor on a NEW project."
  for f in "$ROOT"/supabase/migrations/*.sql; do
    echo; echo "-- >>> $(basename "$f")"; cat "$f"
  done
} > "$OUT"
echo "Wrote $OUT"
