# Cadence social backend: status, limitations and production readiness

Status as of 6 December 2026. Environment: Supabase `cadence-dev` (free plan). There is no production environment yet.

## 1. What is done

| Area | Status | Evidence |
|---|---|---|
| Schema, RLS, grants (6 migrations) | **Implemented, applied** | Migration history in Supabase matches `supabase/migrations/` filenames |
| Email sign-up / sign-in / reset, unique case-insensitive usernames, display names, illustrated avatars | **Implemented** | `src/cloud/auth.tsx`, `ProfileForm.tsx`, `save_profile` |
| Guest mode (no account) | **Implemented, visually checked** | Screenshots of every page in guest mode match the original prototype |
| Guest-history import (skips seed/demo data, idempotent) | **Implemented, test written** | `import_local_history`, security test section 6 |
| Friends by exact username or invite link; requests send/accept/decline/cancel; unfriend; block; report | **Implemented, test written** | Friends page, security test sections 3–5 |
| Privacy-gated friend status, weekly minutes, streaks, recent records, friends-only leaderboard | **Implemented, test written** | `get_friends`, `get_leaderboard`, security test section 3 |
| Realtime: private user nudge channel, room presence, online pill | **Implemented. Policy logic tested in SQL** | `realtime.messages` policies, security test section 8 |
| Shared study rooms (friends only, no chat/voice/video) | **Implemented, test written** | Rooms panel, room focus card, security test section 7 |
| Server-timed sessions, idempotent rewards, demo exclusion, one active session, overlap prevention | **Implemented, test written** | security test section 6 |
| Offline outbox and reconciliation, multi-tab locking | **Implemented, unit tested** | `src/cloud/outbox.ts`, `sync.tsx`, `npm test` |
| Data export, account deletion, sign out of other devices, privacy toggles, block list | **Implemented, test written** | Settings → Account / Privacy, security test section 9 |
| Rate limits | **Implemented, test written** | security test section 10 |
| Type check, unit tests (11), production build | **Passing** | `npm run typecheck`, `npm test`, `npm run build` |

"Test written" means the check is in `supabase/tests/security_test.sql`, which passes in full. Results are in section 4.

## 2. Partial or blocked

| Item | State | What's needed |
|---|---|---|
| Google sign-in | **Code done. Blocked on provider setup** | Owner creates the Google OAuth client and enables the provider (steps in `docs/SETUP.md` §4) |
| End-to-end API and Realtime tests (`npm run test:integration`) | **Written, not run** | The build container can't reach supabase.co. Run on any machine with network access and `.env.test.local` |
| Signed-in UI walkthrough with three real browsers | **Not done** | Same network limit. Needs a local run or a hosted preview |
| Realtime revocation after a block | **Partial by platform design** | Data access stops immediately. An already-open room presence channel can stay connected until the next token refresh (≤ 1 hour). Mitigation: shorter token lifetime |
| Email sending | **Dev only** | The built-in Supabase mailer only sends to members of the Supabase organization, at most 2 emails an hour. Custom SMTP is needed before anyone else can create an account |
| Moderation | **Data model only** | Reports are stored and protected, but there is no moderator console yet. Review happens in the Supabase dashboard |
| Leaked-password protection | **Off** | A Supabase Auth setting, which may need a paid plan. Decide at production setup |
| In-Claude preview | **Guest mode only** | The preview sandbox blocks network calls, so it shows the labelled sample Friends page |
| "Vinyl crackle" sound | **Not present in the original prototype** | The existing chime and sound settings are preserved unchanged. A crackle loop would be new work |
| FK indexes from the performance advisor (info level) | **Prepared, not applied** | `supabase/pending/fk_indexes.sql`, to bundle into the next database change |

Intentionally not built (per brief): direct messages, voice/video, public directory or search, courses backend, parent accounts, subscriptions or payments.

## 3. Advisor results (live database)

- **Security:**
  - "SECURITY DEFINER callable by signed-in users" lists the 33 API functions. This is intentional. Each one is justified and checked in `SECURITY_AND_PRIVACY.md` §3.
  - "RLS enabled, no policy" on `moderation_actions` is intentional: students have no access.
  - Leaked-password protection is off (see above).
- **Performance:** info-level only. There are unused indexes (expected with no traffic yet) and 9 foreign keys without a covering index (fix prepared).

## 4. Security test results

**116 passed, 0 failed.** The run was a fresh Postgres 16 database with all six migrations applied in order, plus a minimal Supabase stub (`supabase/tests/run_local.sh`, 6 December 2026). The run uses five identities acting through the real `anon`/`authenticated` roles with forged JWT claims.

Two checks failed on the first run and were fixed **in the tests, not the backend**. In both cases the backend was behaving correctly:
- The test expected "studying" status after turning on only `share_online`. The backend correctly showed "online", because studying status needs its own `share_studying` opt-in. The test now checks both stages.
- The demo-session test created a session overlapping another completed session. The backend correctly refused it through the no-overlap rule. The test now uses a non-overlapping time.

**Live database audit** (read-only queries on `cadence-dev`, same day):
- 0 tables without RLS.
- 0 definer functions without a pinned search_path. All functions are owned by postgres.
- 0 functions executable by anon. Only the 3 policy helpers in `private` are executable by signed-in users.
- 0 INSERT/DELETE/TRUNCATE grants to browser roles.
- 0 email columns in the API schema.
- 2 Realtime policies installed.
- The only table anon can read is the public store catalogue (`store_items`), which is intentional.

`supabase/tests/security_test.sql` can also be pasted into the Supabase SQL Editor to repeat the functional run against the live database. It rolls back everything.

## 5. Production-readiness checklist

**Accounts and environments**
- [ ] Separate production Supabase project, Pro plan for backups and point-in-time recovery (needs owner approval, about US$25/month)
- [ ] Keep `cadence-dev` for development. Apply migrations to production only via `supabase db push` from Git
- [ ] Custom domain and HTTPS hosting for the web app. Production Site URL and redirect URLs in Auth settings

**Auth**
- [ ] Google OAuth client in Production mode, with a verified consent screen
- [ ] Custom SMTP with SPF/DKIM on a Cadence domain, and branded email templates
- [ ] Access-token lifetime ≤ 1 hour (consider 15 minutes). Leaked-password protection on. CAPTCHA on sign-up
- [ ] Realtime "Allow public access" off

**Safety and legal**
- [ ] Legal advice on the questions in `SECURITY_AND_PRIVACY.md` §9 (Privacy Act, Children's Online Privacy Code, social media minimum age, Online Safety codes)
- [ ] Privacy policy, terms and collection notice written for students and parents
- [ ] Moderator console, report triage process, response targets, escalation path
- [ ] Age assurance / parental consent approach decided

**Operations**
- [ ] Error monitoring for the web app, plus Supabase log alerts
- [ ] Scheduled clean-up for old rate events, presence tabs and expired invites (pg_cron)
- [ ] Load test of heartbeat and friends queries at expected class sizes
- [ ] Backup restore drill

## 6. Next priorities

1. Run the integration tests and a three-browser walkthrough from a machine with network access, and fix anything found.
2. Set up Google OAuth and custom SMTP.
3. Get legal advice on the under-16 questions before any public launch.
4. Build a minimal moderator view for reports.
5. Set up production project, hosting and monitoring.

## 7. Micro-interactions: deferred and known limits

- **Desk lamp switch (not built).** The Home lamp is part of one flattened scene illustration (`environment/home-study-room`), with its glow, window light and shadows painted in. A convincing on/off would need the scene split into ambient, lamp-glow and shadow layers; a colour filter over the whole page would look crude. Needs new layered art before it can be done well.
- **Notebook page turns (not built).** No screen shows a paged notebook: goals and tasks are single cards, so there is no page change for a page turn to serve. Ticks use a pen-drawn stroke instead.
- **Ambient movement (not built).** Optional; skipped so nothing moves continuously during focus.
- **Friends' completed-session indicator (not built).** Presence data carries status (online, studying, break) but no "just finished a session" event, and the brief forbids inferring one. Real status changes get a single calm ring on the presence dot.
- **Shared sessions.** A shared start runs through the same turntable start sequence as a solo start (release, carry, touchdown), timed by the room's server start; there is no extra coordinated animation.
- **Milestones.** There is no rarity system. The first record and every tenth get a slower reveal with a pass of light across the sleeve; streaks of 7, 14, 30, 50, 100 and 365 days get a warm glow on the odometer. No reward rules changed.
- **Pop-up exits.** Dialogs rise in on open; the shared `Modal` still unmounts instantly on close.
- **Turntable artwork under the arm** was rebuilt (see `tools/repair_tonearm_underlay.py`). At very large sizes, the brass plate's ring texture under the arm's path is slightly smoother than the untouched plate.
- **Sounds** are original syntheses (`tools/sfx/synth_sfx.py`, `src/assets/sfx/README.md`). They were tuned by measurement in a headless environment and need a listening pass on real speakers and headphones.

**One audio system.** The turntable work was merged onto the music and sound branch. The tonearm, dial and sleeve samples (`src/audio/mechanical.ts`) play through the shared engine's sound-effects bus, so "Button sounds" and the volume slider govern them. On the Study page the tonearm's own sounds replace the generic start/pause/resume sounds. The completion chime is the shared synthesised chime; on the Study page it is booked 1.4 s after the countdown ends so it lands as the arm settles on its rest.
