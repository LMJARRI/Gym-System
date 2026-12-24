#!/usr/bin/env bash
# Applies every migration to a throwaway LOCAL Postgres database and runs supabase/tests/platform.sql.
# Needs psql and a local server (PGHOST/PGUSER/PGPASSWORD as usual). It never touches Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
db="gym_system_test_$$"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }
export PGOPTIONS='--client-min-messages=warning'
run -f supabase/tests/supabase-stub.sql
for f in supabase/migrations/*.sql; do run -1 -f "$f"; done
run -1 -f supabase/migrations/0006_platform_panel.sql # must be safe to run twice
PGOPTIONS='' run -At -f supabase/tests/platform.sql 2>&1 | grep -v '^$' | sed 's/^psql:[^ ]* NOTICE:  //'
echo "Base de datos: todo ok"
