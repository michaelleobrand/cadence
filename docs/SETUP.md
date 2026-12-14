# Cadence social backend: setup

Cadence runs as a static React app that talks directly to Supabase (Postgres, Auth, Realtime). All rules (who can see what, rewards, rate limits) live in the database. The only server code is a health check on Vercel (`api/health.js`).

How changes are tested and deployed, and the account-owner steps, are in [DEPLOY.md](DEPLOY.md).

## 1. Environment

| Item | Value |
|---|---|
| Supabase project (dev) | `cadence-dev`, ref `grmlpeqcauejvcnfvojy`, free plan |
| API URL | `https://grmlpeqcauejvcnfvojy.supabase.co` |
| Browser key | the **publishable** key (`sb_publishable_…`), safe to ship in the app |

Create `.env.local` from `.env.example`:

```
VITE_SUPABASE_URL=https://grmlpeqcauejvcnfvojy.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
# Optional: send browser errors to Sentry (personal details are stripped first)
VITE_SENTRY_DSN=
```

Never put the service-role / secret key, the database password, or Google client secret in any `VITE_` variable, in Git, or in docs. The app does not need them.

Without these variables (or in the in-Claude artifact build) the app runs in guest mode exactly as before: timer, records, calendar, store and settings stay on the device, and the Friends page shows a labelled sample.

```
npm install
npm run dev            # http://localhost:5173
npm test               # unit tests
npm run typecheck
npm run build
```

## 2. Database migrations

Migrations are in `supabase/migrations/` and are applied in filename order:

| File | Contents |
|---|---|
| `…015759_foundation.sql` | private schema, profiles, preferences, privacy settings, rate limiting |
| `…015843_social_and_study_tables.sql` | friends, requests, blocks, invites, reports, moderation, rooms, sessions, records, store, coin ledger, presence |
| `…015925_functions_helpers.sql` | internal helpers (private schema) |
| `…025100_functions_social.sql` | profile, friends, blocking, reporting, invites, leaderboard, presence |
| `…025101_functions_sessions_rooms.sql` | sessions, rewards, offline sync, import, store, rooms, export, deletion, privileges |
| `…025102_realtime.sql` | Realtime channel authorisation |
| `…080000_fk_indexes.sql` | indexes for the foreign keys the advisors flagged |
| `…080100_private_tables_rls.sql` | row-level security and no API access on the three internal tables |
| `…080200_scheduled_cleanups.sql` | nightly clean-up (16:30 UTC, 03:30 in Melbourne summer) of old rate-limit records, stale tabs, dead invites and cron history |

Migrations reach `cadence-dev` only through GitHub: when checks pass on `main`, the release job applies new ones (see [DEPLOY.md](DEPLOY.md)). Do not paste them into the SQL Editor or push them by hand.

Locally, `npx supabase start` builds a database from all of them, and `npx supabase db reset` rebuilds it.

## 3. Supabase dashboard settings (one-off, needs the project owner)

**Authentication → URL Configuration**
- Site URL: the staging link, `https://cadence-green-six.vercel.app` (later your production URL).
- Redirect URLs: `http://localhost:5173/**`, `https://cadence-green-six.vercel.app/**` and the preview links, `https://cadence-*-cadence-88d7.vercel.app/**`.

**Authentication → Sign In / Providers → Email**
- Keep "Confirm email" on.
- The built-in email sender is for testing only: it sends just to members of your Supabase organization, at most 2 emails an hour. Anyone else trying to create an account sees "We can’t send email to that address yet". Before inviting other people, set up custom SMTP (Authentication → Emails → SMTP settings) with a provider such as Resend, Postmark or AWS SES.

**Authentication → Sessions (or JWT settings)**
- Keep the access-token lifetime at 1 hour or shorter. Realtime re-checks channel permissions when the token refreshes, so a shorter lifetime revokes access sooner after a block.

**Realtime → Settings**
- Turn **off** "Allow public access", so only private (authorised) channels work. Cadence only uses private channels.

## 4. Google sign-in (needs the project owner, about 10 minutes)

1. Go to <https://console.cloud.google.com/>, create or pick a project.
2. **APIs & Services → OAuth consent screen**: choose External, app name "Cadence", your support email, and add the scopes `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. Add yourself as a test user while in Testing mode.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web application**.
   - Authorised JavaScript origins: `http://localhost:5173` (and later your production domain).
   - Authorised redirect URIs: `https://grmlpeqcauejvcnfvojy.supabase.co/auth/v1/callback`
4. Copy the Client ID and Client secret.
5. In Supabase: **Authentication → Sign In / Providers → Google**, turn it on, paste the Client ID and secret, Save.
6. Test: open the app, Sign in → Continue with Google.

The secret goes only into the Supabase dashboard. It is never stored in the app or in Git.

## 5. Tests

| Command | What it does | Needs |
|---|---|---|
| `npm test` | unit tests (timer, sync, shared timer, error-report scrubbing) | nothing |
| `npm run test:backend` | rebuilds the **local** database from the migrations, creates the five test accounts, runs the SQL security and maintenance checks (`supabase/tests/*_test.sql`, 133 checks), then the API and live-update tests | Docker and the local stack (`npx supabase start`, see DEPLOY.md) |
| `npm run test:e2e` | browser tests in Chrome, desktop and phone: every page, sign-up, sign-in and a live friend request between two browsers | a build pointed at the local stack (see DEPLOY.md), or `E2E_BASE_URL` for a hosted deployment |

GitHub Actions runs all of these on every push, against a throwaway database. Test accounts are `cadence.test.{alpha,bravo,charlie,delta,echo}@example.com` (synthetic, no real people). `scripts/ci/create-test-users.mjs` creates them in the local stack only, with a random password per run, and refuses any other address.
