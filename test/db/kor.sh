#!/usr/bin/env bash
# Bygger schemat från noll i en tillfällig databas och kontrollerar det.
# Anslutningen tas från de vanliga PG-variablerna (PGHOST, PGUSER, PGPASSWORD).
# Rollen måste vara superanvändare. Rör aldrig någon befintlig databas.
set -euo pipefail
cd "$(dirname "$0")/../.."

db="jarvis_test_$$"
createdb "$db"
trap 'dropdb "$db"' EXIT

kor() { PGOPTIONS='-c client_min_messages=warning' psql -X -q -v ON_ERROR_STOP=1 -d "$db" "$@"; }

kor -f test/db/plattform.sql
for fil in supabase/migrations/*.sql; do
  echo "  $(basename "$fil")"
  kor -1 -f "$fil"
done
kor -f test/db/kontroll.sql
echo "Schemat går att bygga från noll och kontrollerna går igenom."
