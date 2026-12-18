#!/usr/bin/env bash
# Runs every SQL test file in supabase/tests (security_test.sql, maintenance_test.sql, ...)
# against a database and fails unless every check passed and at least the expected number
# of checks ran.
#
# Each file runs inside one transaction and ends with ROLLBACK, so it leaves no data. They
# need the five test accounts (scripts/ci/create-test-users.mjs) to exist with no usernames
# yet, so run this before the integration tests.
#
# Usage: DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres scripts/ci/db-tests.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
EXPECTED_MIN="${DB_TESTS_MIN:-131}"

out="$(mktemp)"
trap 'rm -f "$out"' EXIT

total=0; failed=0
for f in supabase/tests/*_test.sql; do
  # -A -t: unaligned rows only. Columns: summary, n, ok, test, detail (tab separated).
  psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -A -t -F $'\t' -P pager=off -f "$f" > "$out"
  t=$(awk -F'\t' 'NF >= 4' "$out" | wc -l | tr -d ' ')
  x=$(awk -F'\t' 'NF >= 4 && $3 == "f"' "$out" | wc -l | tr -d ' ')
  echo "$(basename "$f"): $((t - x)) passed, ${x} failed"
  if [ "$x" -ne 0 ]; then
    awk -F'\t' 'NF >= 4 && $3 == "f" { printf "  FAILED #%s %s\n      %s\n", $2, $4, $5 }' "$out"
  fi
  if [ "$t" -eq 0 ]; then echo "  No checks ran. The file stopped early or its final summary query is missing."; failed=$((failed + 1)); fi
  total=$((total + t)); failed=$((failed + x))
done

echo "Database tests: $((total - failed)) passed, ${failed} failed (${total} checks, at least ${EXPECTED_MIN} expected)"
[ "$failed" -eq 0 ] || exit 1
if [ "$total" -lt "$EXPECTED_MIN" ]; then
  echo "Fewer checks ran than expected. A test was dropped or a file stopped early."
  exit 1
fi
