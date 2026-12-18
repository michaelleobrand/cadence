#!/usr/bin/env node
// Fails if a built site contains anything that must never reach a browser: server keys,
// tokens, private keys, database URLs with passwords, or source maps.
//
// Usage: node scripts/ci/check-bundle.mjs [dist] [dist-artifact] ...
// Prints the file and the kind of secret, never the matched value itself.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const rules = [
  { name: 'a Supabase secret key', re: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { name: 'a Supabase service-role reference', re: /service_role/ },
  { name: 'a Sentry auth token', re: /sntry[su]_[A-Za-z0-9+/=_-]{20,}/ },
  { name: 'a Google OAuth client secret', re: /GOCSPX-[A-Za-z0-9_-]{10,}/ },
  { name: 'a Stripe secret or restricted key', re: /\b(sk|rk)_(live|test)_[A-Za-z0-9]{10,}/ },
  { name: 'an Anthropic API key', re: /sk-ant-[A-Za-z0-9_-]{10,}/ },
  { name: 'an AWS access key ID', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'a Resend API key', re: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/ },
  { name: 'a private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'a database URL with a password', re: /postgres(?:ql)?:\/\/[^\s"'`:/@]+:[^\s"'`@]+@/ },
];

// Any JWT in the bundle must be a public (anon) key. A service-role JWT bypasses every rule.
const jwtRe = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;
const textFile = /\.(m?js|cjs|css|html?|json|txt|svg|xml|webmanifest)$/i;

const dirs = process.argv.slice(2);
if (dirs.length === 0) dirs.push('dist');

const problems = [];
let scanned = 0;

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const info = statSync(path);
    if (info.isDirectory()) { walk(path); continue; }
    const shown = relative(process.cwd(), path);
    if (/\.map$/i.test(entry)) { problems.push(`${shown}: source map in the output (they must be uploaded to Sentry and deleted, never served)`); continue; }
    if (!textFile.test(entry)) continue;
    scanned++;
    const text = readFileSync(path, 'utf8');
    for (const rule of rules) if (rule.re.test(text)) problems.push(`${shown}: looks like ${rule.name}`);
    for (const match of text.matchAll(jwtRe)) {
      let role = 'unreadable';
      try { role = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')).role ?? 'none'; } catch { /* keep 'unreadable' */ }
      if (role !== 'anon') problems.push(`${shown}: contains a JWT whose role is "${role}" (only anon keys may be public)`);
    }
  }
}

for (const dir of dirs) {
  try {
    if (!statSync(dir).isDirectory()) throw new Error('not a folder');
  } catch {
    console.error(`No ${dir} folder. Run the build first.`);
    process.exit(1);
  }
  walk(dir);
}

if (scanned === 0) {
  console.error(`No text files found in ${dirs.join(', ')}. The build output looks empty.`);
  process.exit(1);
}
if (problems.length > 0) {
  console.error(`Found ${problems.length} problem(s) in the built site:`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`Bundle check passed: ${scanned} files in ${dirs.join(', ')}, no secrets or source maps.`);
