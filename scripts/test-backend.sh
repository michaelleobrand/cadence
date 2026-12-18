#!/usr/bin/env bash
# Runs the whole backend test suite against your local Supabase, the same way CI does:
# a fresh database built from the migrations, the five test accounts, the SQL tests, then
# the integration tests through the real Auth, Data API and Realtime services.
#
# Needs Docker and the local stack running (npx supabase start). It wipes the LOCAL
# database only; it never touches a hosted project.
set -euo pipefail
cd "$(dirname "$0")/.."

npx supabase db reset --no-seed
eval "$(npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY|DB_URL)=')"
export CADENCE_TEST_PASSWORD="${CADENCE_TEST_PASSWORD:-$(openssl rand -hex 24)}"

SUPABASE_URL="$API_URL" SUPABASE_SECRET_KEY="$SECRET_KEY" node scripts/ci/create-test-users.mjs
DB_URL="$DB_URL" scripts/ci/db-tests.sh
VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" \
  npx vitest run --config vitest.integration.config.ts
