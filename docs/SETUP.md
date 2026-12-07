# Cadence social backend: setup

Cadence runs as a static React app that talks directly to Supabase (Postgres, Auth, Realtime). There is no custom server. All rules (who can see what, rewards, rate limits) live in the database.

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

With the Supabase CLI: `supabase link --project-ref grmlpeqcauejvcnfvojy` then `supabase db push`.
Without it: paste each file into **SQL Editor → New query → Run**, in order.

## 3. Supabase dashboard settings (one-off, needs the project owner)

**Authentication → URL Configuration**
- Site URL: `http://localhost:5173` for development (later your production URL).
- Redirect URLs: add `http://localhost:5173/**` and, later, `https://<your-domain>/**`.

**Authentication → Sign In / Providers → Email**
- Keep "Confirm email" on.
- The built-in email sender is rate limited and meant for testing. Before real users, set up custom SMTP (Authentication → Emails → SMTP settings) with a provider such as Resend, Postmark or AWS SES.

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
| `npm test` | unit tests (timer, sync, shared timer) | nothing |
| `psql "$DB_URL" -f supabase/tests/security_test.sql` (or paste into SQL Editor) | 100+ database security checks acting as anon / five students, then rolls back | migrations applied, test accounts present |
| `npm run test:integration` | the same flows through the real API with three signed-in browsers' worth of clients, including Realtime | `.env.local`, `.env.test.local` with `CADENCE_TEST_PASSWORD`, network access to Supabase |

Test accounts are `cadence.test.{alpha,bravo,charlie,delta,echo}@example.com` (synthetic, no real people). Their password is only in `.env.test.local`, which is git-ignored.
