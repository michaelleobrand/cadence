# Deploying Cadence

How code, the database and the website get from a change to the staging link, and the
one-time steps that only an account owner can do.

## How it fits together

| Piece | What it does | Who changes it |
|---|---|---|
| GitHub `cadence` | Holds the code and the database migrations. Runs the checks on every push. | Pushes and merged pull requests |
| Supabase `cadence-dev` (Sydney) | The staging database, sign-in and live updates | Only the **Release database changes** job in GitHub Actions |
| Vercel project `cadence` (team Cadence, functions in `syd1`) | Builds the site. A preview link for every branch, and the staging link from `main` | Every push, automatically |
| Sentry `cadence-g9/cadence-web` | Browser errors, with personal details stripped before sending | Nothing to do |

The everyday flow:

1. Work happens on a branch. Every push runs **CI** in GitHub Actions:
   - **App checks**: type checks, unit tests, both builds, and a scan of the built site for
     anything that looks like a server key.
   - **Database, API and browser tests**: a throwaway Supabase built from
     `supabase/migrations`, the SQL security and maintenance tests, the database advisors,
     the API and live-update tests with five test accounts, then browser tests of a
     production build on desktop and phone.
2. Vercel builds a preview link for the branch. **Hosted site checks** then run the browser
   tests against that real deployment and report on the commit.
3. A pull request into `main` is merged once its checks are green.
4. On `main`, CI runs again. When it passes, **Release database changes** applies any new
   migrations to `cadence-dev`. Vercel builds `main` straight away but holds it back until
   all three CI jobs have passed (step 6), then moves the staging link to it. The hosted
   checks then run against it.

Database changes reach `cadence-dev` only through the release job. Nobody pastes SQL into the
Supabase dashboard, and nobody runs `supabase db push` against it by hand.

## One-time setup

Steps 1 to 6 are needed before the first release. The workflows show errors that point
back to these step numbers if something is missing.

### 1. Give Claude access to the GitHub repository

1. Open <https://claude.ai/connect-github> and connect your GitHub account.
2. From the same page, install the Claude GitHub App with access to the `cadence` repository.
3. In the Cadence project in Claude, open **Project settings → Repositories** and add `cadence`.

### 2. Connect Vercel to GitHub

1. Open <https://vercel.com/new> and switch to the **Cadence** team at the top left.
2. Under **Import Git Repository**, choose GitHub and install the Vercel GitHub App. Give it
   access to `cadence` (or **Adjust GitHub App Permissions** if it is already installed).
3. Stop there. Claude creates the project with the right settings (listed under
   "Vercel project settings" below).

### 3. Add the Supabase release token to GitHub

The release job needs a Supabase access token that can change `cadence-dev` and nothing else.

1. Open <https://supabase.com/dashboard/account/tokens> and generate a new token.
2. Name it `GitHub release (cadence-dev)`. Scope it to the **cadence-dev** project only,
   with these permissions:
   - Project settings: Read only
   - Database: Read and write
   - Connection pooling: Read only
   - Advisors: Read only
   - Production branches: Read only
3. Copy the token (it starts with `sbp_`). It is shown once.
4. In GitHub, open the repository's **Settings → Secrets and variables → Actions → New
   repository secret**. Name it `SUPABASE_ACCESS_TOKEN` and paste the token.

The token lets the release job sign in to the database with a short-lived role, so the
database password is not needed. If the release job ever reports that it needs a password,
add a second secret named `SUPABASE_DB_PASSWORD` with the database password
(Supabase → cadence-dev → **Database → Settings**).

Paste secrets only into these settings pages, never into chat, code or documents.

### 4. Change two Supabase settings

In the Supabase dashboard for **cadence-dev**:

1. **Realtime → Settings**: turn off **Allow public access**. Cadence only uses private
   channels, which check who may listen.
2. **Authentication → URL Configuration**:
   - Site URL: the staging link, `https://cadence-green-six.vercel.app`.
   - Redirect URLs: keep `http://localhost:5173/**` and add:
     - `https://cadence-green-six.vercel.app/**`
     - `https://cadence-*-cadence-88d7.vercel.app/**` (preview links)

### 5. Add the Vercel bypass secret to GitHub

Preview links are protected by Vercel sign-in. The hosted checks get through with a bypass
secret.

1. In Vercel, open the `cadence` project → **Settings → Deployment Protection →
   Protection Bypass for Automation**. Claude creates the secret when it sets up the
   project. Copy it from there.
2. In GitHub, add a repository secret named `VERCEL_AUTOMATION_BYPASS_SECRET` with that value.

### 6. Make the staging link wait for the database release

Vercel builds `main` as soon as it is pushed, while CI is still testing it. Without this
step, the staging link can move to new code a few minutes before its database changes are
released, or even when the tests fail.

1. In Vercel, open the `cadence` project → **Settings → Build and Deployment → Deployment
   Checks** and select **Add Checks**.
2. Choose **GitHub** and add all three CI checks: **App checks**, **Database, API and
   browser tests** and **Release database changes to cadence-dev**. All three are needed:
   when a test fails, the release job is skipped, and GitHub can count a skipped job as
   passed. If the release check isn't offered yet (it only runs on `main`), add the other
   two now and come back for it after the first release.
3. In **Settings → Environments → Production**, check that automatic aliasing for
   production is on. It is on by default.

A deployment that is waiting shows the checks it is waiting for on its page in Vercel.
**Force Promote** on that page skips the wait. Use it only to fix staging in a hurry.

### 7. Require the checks before merging to `main`

GitHub enforces this on a private repository only with GitHub Pro (US$4 a month) or a
paid organisation plan. On the free plan, skip this step and merge only when both checks
are green.

In GitHub, open **Settings → Rules → Rulesets → New branch ruleset**:

- Name: `main`. Enforcement status: **Active**.
- Target branches: **Include default branch**.
- Turn on **Restrict deletions**, **Block force pushes** and **Require a pull request before
  merging** (0 required approvals is fine for two people).
- Turn on **Require status checks to pass** and add **App checks** and
  **Database, API and browser tests**. These names appear after CI has run once.

### 8. Switch on Google sign-in

Follow section 4 of [SETUP.md](SETUP.md). When Google asks for authorised JavaScript origins,
add the staging link as well as `http://localhost:5173`. The client secret goes only into
the Supabase dashboard.

### 9. Optional: readable stack traces in Sentry

Without this, Sentry still records errors, with minified stack traces.

1. In Sentry, open **Settings → Developer Settings → Organization Tokens** and create a token
   named `Vercel source maps`.
2. In Vercel, open the `cadence` project → **Settings → Environment Variables** and add
   `SENTRY_AUTH_TOKEN` for Production and Preview, marked **Sensitive**.

The build then uploads source maps to Sentry and deletes them, so they are never served.

### 10. Before anyone outside the team uses staging

Move the Vercel team to **Pro**. The Hobby plan is for non-commercial use only.

## Vercel project settings

Claude sets these through the Vercel connector. They are listed here so they can be checked
or recreated.

| Setting | Value |
|---|---|
| Project | `cadence` in the Cadence team, connected to the GitHub repository |
| Framework, install, build, output | from `vercel.json`: Vite, `npm ci`, `npm run build`, `dist` |
| Function region | `syd1` (Sydney), from `vercel.json` |
| Node.js | 22.x |
| Production branch | `main`, served at the staging link `https://cadence-green-six.vercel.app` |
| Preview links | `https://cadence-git-<branch>-cadence-88d7.vercel.app` for each branch, plus one per deployment |
| `VITE_SUPABASE_URL` | `https://grmlpeqcauejvcnfvojy.supabase.co` (Production and Preview) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the cadence-dev publishable key, `sb_publishable_…` (Production and Preview) |
| `VITE_SENTRY_DSN` | the `cadence-web` DSN from Sentry (Production and Preview) |
| `VERCEL_PREVIEW_FEEDBACK_ENABLED` | `0`. The Vercel Toolbar is also switched off for previews and production in the project settings |
| Deployment protection | Standard Protection with Vercel Authentication: previews and deployment URLs need a Vercel sign-in (or the Protection Bypass for Automation secret), the staging link is public |
| Deployment Checks | **App checks**, **Database, API and browser tests** and **Release database changes to cadence-dev** (you add these in step 6) |

Only public values go in `VITE_` variables, because they end up in the browser. The secret
scan in CI fails the build if a server key ever does.

## Changing the database

1. Create a migration: `npx supabase migration new short_description`. Write the SQL in the
   new file in `supabase/migrations/`.
2. Add checks for it to `supabase/tests/` (security checks for any new table or function).
3. Run `npm run test:backend` locally (see below). Push, and let CI run the same tests.
4. Merge. The release job applies it to `cadence-dev`. The job log lists exactly which
   migrations it applied.

Never edit a migration that has already been released. To undo one, write a new migration
that reverses it.

Write each change so the version of the site already on staging keeps working with it: add
new columns, tables and functions in one release, and remove old ones only in a later
release once nothing uses them. Then a website rollback is always safe, because rolling
back the site does not roll back the database.

## Rolling back

- **Website**: in Vercel, open the `cadence` project and select **Instant Rollback** on the
  production deployment tile. Choose the deployment to go back to, then **Continue** and
  **Confirm Rollback**. The staging link switches at once. On the Hobby plan you can only go
  back to the deployment just before the current one; on Pro you can pick any earlier one.
- After a rollback, new pushes to `main` no longer go to the staging link by themselves.
  Once the fix is merged, select **Manage** on the production deployment tile, choose the
  new deployment and **Confirm**. That turns automatic updates back on.
- **Database**: write and merge a migration that reverses the change. There is no automatic
  undo for migrations.

## Running everything locally

Needs Node 22 and Docker.

```bash
npm ci
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,storage-api,mailpit,postgres-meta
npm run test:backend     # fresh local database, 133 SQL checks, then the API and live-update tests
```

For the browser tests against the local stack:

```bash
eval "$(npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
export CADENCE_TEST_PASSWORD="$(openssl rand -hex 24)"
SUPABASE_URL="$API_URL" SUPABASE_SECRET_KEY="$SECRET_KEY" node scripts/ci/create-test-users.mjs
VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" npm run build
VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY" npm run test:e2e
```

To run the browser tests against a hosted deployment instead:

```bash
E2E_BASE_URL=https://<deployment> VERCEL_PROTECTION_BYPASS=<secret> \
  npx playwright test tests/e2e/guest.spec.ts tests/e2e/deployment.spec.ts tests/e2e/signin.spec.ts
```

`signin.spec.ts` stands in for the account server's replies, so it creates no accounts and
sends no email.

`create-test-users.mjs` refuses any address other than the local stack, so test accounts are
never created in a hosted project by accident.

## When something fails

| Symptom | Cause and fix |
|---|---|
| "Database changes not released" error on `main` | `SUPABASE_ACCESS_TOKEN` is missing (step 3). Add it, then open the failed run in GitHub and select **Re-run failed jobs**. |
| Staging link doesn't update after a merge | Vercel is waiting for the CI checks (step 6). Its deployment page shows which one. If a check failed, fix it on a branch and merge again. After an Instant Rollback, see "Rolling back" above. |
| Release job fails with a permission error | The token lacks a permission. The log names it. Add it to the token in Supabase, or create a new token with it. |
| Hosted site checks: "Deployment is protected" | `VERCEL_AUTOMATION_BYPASS_SECRET` is missing or out of date (step 5). |
| Hosted site checks never start | They run only once `.github/workflows/hosted-checks.yml` is on `main`. Before that, use **Actions → Hosted site checks → Run workflow** with the deployment URL. |
| Sign-in redirects to the wrong site | Supabase URL Configuration (step 4) is missing the staging or preview address. |
| Sign-in or sign-up says "Cadence couldn’t reach its account server" | The Supabase project is paused, restarting or down. Free projects pause after a week without use: open the project in Supabase, select **Restore project**, and try again once it shows as healthy. If it is already healthy, check [status.supabase.com](https://status.supabase.com). Sentry gets an "Account server problem" event each time this happens. |
| Sign-up says "We can’t send email to that address yet" | Supabase's built-in email sender only writes to members of your Supabase organization, at most 2 emails an hour. Test with a team address, or set up custom SMTP (`docs/SETUP.md` §3) before inviting anyone else. |
| "Continue with Google" says it isn't set up | The Google provider is off in Supabase (step 8). |
| Live updates stop on staging | Check **Realtime → Settings** in Supabase, and the Realtime logs. Open tabs reconnect by themselves within about 15 seconds after a Realtime restart. |
