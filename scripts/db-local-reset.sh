#!/usr/bin/env bash
# Recrea la base de pruebas local: simulador de Supabase + todas las migraciones.
# Uso: PGHOST=/tmp PGPORT=54329 scripts/db-local-reset.sh [nombre_base]
set -euo pipefail
DB="${1:-zm_test}"
DIR="$(cd "$(dirname "$0")/.." && pwd)"
psql -U postgres -qc "drop database if exists $DB with (force)" -c "create database $DB" >/dev/null
psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -qf "$DIR/tests/db/shim-supabase.sql" >/dev/null 2>&1 || \
  psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -qf "$DIR/tests/db/shim-supabase.sql"
psql -U postgres -qc "grant create on database $DB to supa_admin" >/dev/null
for f in "$DIR"/supabase/migrations/*.sql; do
  psql -U supa_admin -d "$DB" -v ON_ERROR_STOP=1 -q -f "$f" 2>&1 | grep -v -E '^(NOTICE|psql:.*NOTICE)' || true
  test "${PIPESTATUS[0]}" -eq 0 || { echo "FALLÓ: $f"; exit 1; }
done
echo "Base $DB lista"
