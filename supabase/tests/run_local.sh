#!/usr/bin/env bash
# Runs every migration plus the security tests against a throwaway local Postgres 16
# with a minimal Supabase stub (auth.users, auth.uid(), realtime.messages, roles).
# Usage: PGHOST=/tmp/pg PGPORT=5433 PGUSER=postgres supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
P="psql -v ON_ERROR_STOP=1 -q -X"
$P -d postgres -c "drop database if exists cadence_test" -c "create database cadence_test"
$P -d cadence_test -f supabase/tests/local_supabase_stub.sql
for f in supabase/migrations/*.sql; do $P -d cadence_test -f "$f"; done
$P -d cadence_test -c "insert into auth.users (email) select 'cadence.test.'||n||'@example.com' from unnest(array['alpha','bravo','charlie','delta','echo']) n"
$P -d cadence_test -P pager=off -f supabase/tests/security_test.sql | grep -E "passed|\| f  \|" | sort -u
