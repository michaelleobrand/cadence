#!/usr/bin/env node
// Creates the five synthetic test accounts (cadence.test.<name>@example.com) that the
// database security tests and the integration tests sign in as.
//
// Local stack only. It needs the stack's secret key, so it refuses any URL that is not
// on this machine. Run after `supabase start`:
//
//   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SECRET_KEY=... CADENCE_TEST_PASSWORD=... \
//     node scripts/ci/create-test-users.mjs
//
// Safe to run twice: an account that already exists gets its password reset and its
// email confirmed, and nothing else changes.
import { createClient } from '@supabase/supabase-js';

export const TEST_NAMES = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];

const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.CADENCE_TEST_PASSWORD;

function fail(message) {
  console.error(`create-test-users: ${message}`);
  process.exit(1);
}

if (!url || !key || !password) fail('SUPABASE_URL, SUPABASE_SECRET_KEY and CADENCE_TEST_PASSWORD must all be set.');
const host = new URL(url).hostname;
if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
  fail(`refusing to create test accounts on ${host}. This script is for the local stack only.`);
}
if (password.length < 12) fail('CADENCE_TEST_PASSWORD must be at least 12 characters.');

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUserId(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email === email);
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

// Auth restarts after `supabase db reset`, so give it up to a minute to come back.
async function createUser(email) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      const status = res.error?.status ?? 200;
      if (!res.error || (status < 500 && res.error.name !== 'AuthRetryableFetchError') || attempt >= 30) return res;
    } catch (e) {
      if (attempt >= 30) throw e;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

for (const name of TEST_NAMES) {
  const email = `cadence.test.${name}@example.com`;
  const { data, error } = await createUser(email);
  if (!error) {
    console.log(`created ${email} (${data.user.id})`);
    continue;
  }
  if (error.code !== 'email_exists' && !/already been registered/i.test(error.message)) fail(`${email}: ${error.message}`);
  const id = await findUserId(email);
  if (!id) fail(`${email} exists but could not be found to reset it.`);
  const upd = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
  if (upd.error) fail(`${email}: ${upd.error.message}`);
  console.log(`reset ${email} (${id})`);
}
