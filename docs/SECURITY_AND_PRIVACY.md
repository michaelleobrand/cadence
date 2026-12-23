# Cadence social backend: security and privacy report

Scope: the Supabase database, Auth and Realtime configuration, and the browser client in `src/cloud/`. This is an engineering report, not a legal opinion. Nothing here claims compliance with any law.

## 1. Threat model in one paragraph

Every request comes from a browser we do not control, so all input is untrusted. The browser holds only the publishable key and the student's own session token. Anything a student can do, they can do with `curl` and that token. So every rule is enforced in Postgres: Row Level Security (RLS), column grants, and functions that derive the caller from the token. The app UI only reflects those rules.

## 2. Access model

**Tables (schema `public`)**
- RLS is enabled on every table, deny by default.
- `anon` has no table access at all.
- `authenticated` has SELECT only, filtered by RLS to rows the student may see: their own profile, preferences, privacy, sessions, records, ledger, items, requests they are part of, blocks they made, rooms they belong to, and the privacy-filtered `presence` row of friends.
- The only direct writes allowed are column-limited UPDATEs of the student's own `user_preferences` and `privacy_settings` rows.
- No role used by browsers holds INSERT, DELETE or TRUNCATE on any table. Every other change goes through a function.

**Schema `private`** (not exposed by the API)
- Holds rate-limit events, raw per-tab heartbeats, the moderator list and internal helpers.
- `authenticated` can execute only the three helpers that RLS policies call (`are_friends`, `is_room_member`, `is_room_topic_member`). Each returns a boolean about the caller's own relationships.

**Emails** are never in `public`. Friends see username, display name and an illustrated avatar only. A student's own email appears only in their own data export.

## 3. SECURITY DEFINER functions

All 33 API functions are SECURITY DEFINER. Each one:

- runs with `set search_path = ''` and fully qualified names, so no object can be swapped in through the search path;
- is owned by `postgres`, has EXECUTE revoked from `public` and `anon`, and is granted to `authenticated` only;
- takes the caller from `auth.uid()` through `private.require_user()`. No function accepts a "user id of the caller" parameter;
- validates every parameter (formats, ranges, lengths, enum values) and checks state transitions, such as "pending → accepted only by the recipient".

**Why DEFINER rather than INVOKER.** Students hold SELECT-only grants, so writes must run with elevated rights. That keeps the invariants (one pending request per pair, append-only coin ledger, server-timed rewards, rate limits) in one place, where a direct table write can't skip them. Reads like `get_friends` and `get_leaderboard` combine other students' rows with *their* privacy settings. RLS on profiles (own row only) would block that, so the function applies the privacy filter itself and returns only allowed fields. INVOKER would require granting wide table access and moving the privacy logic into many policies, which is harder to audit.

| Function | Caller check and scope |
|---|---|
| `username_available`, `save_profile` | own profile only. Username format, reserved words, case-insensitive uniqueness, age/terms confirmation on first save, rate limited |
| `send_friend_request` | exact username only (no search). Self, blocked and opted-out targets all look like "not found". Duplicates are refused. Rate limited |
| `respond_friend_request` | only the recipient, only while pending |
| `cancel_friend_request` | only the sender, only while pending |
| `remove_friend` | deletes only the pair (caller, target) |
| `block_user` / `unblock_user` | caller is always the blocker. Blocking removes the friendship, closes requests both ways and removes shared room membership |
| `report_user` | caller is the reporter. Reason enum and length limit. Rate limited. Optional block |
| `create_invite` / `revoke_invite` / `redeem_invite` | 192-bit random token, only its SHA-256 stored, single use, 7-day expiry, max 10 active. Revoke only own. Redeem refuses own, blocked, expired and used tokens |
| `get_friends`, `get_friend_requests`, `get_blocked_users`, `get_leaderboard` | caller's own relationships. Each field is gated by the *friend's* privacy flags |
| `heartbeat`, `go_offline` | caller's own tabs only |
| `start_session`, `complete_session`, `end_session` | own sessions only. Server clock decides completion. Idempotent by client UUID. One active session per user |
| `record_offline_session`, `import_local_history` | own only. Plausibility checks. Stored unverified, no coins, no leaderboard credit |
| `purchase_item`, `equip_item` | own ledger. Balance computed server-side. Row lock serialises spending |
| `create_room`, `respond_room_invite`, `start_room`, `leave_room`, `get_my_rooms` | friends only, max 5 invitees, host-only start, members only. Non-friend members are not named |
| `tutor_take` | counts the caller's own AI replies and reports. Refuses past 12 replies a minute or 80 a day, or 30 reports a day |
| `export_my_data` | caller's own data only |
| `delete_my_account` | no parameters. Deletes `auth.users where id = auth.uid()`, and cascades remove the student's data |

**DELETE audit** (every DELETE in the migrations):

| Location | Rows affected |
|---|---|
| `remove_friend`, `block_user` | the single friendship row where the caller is one side |
| `unblock_user` | `blocks` where `blocker_id = caller` |
| `heartbeat`, `go_offline` | `private.presence_tabs` where `user_id = caller` |
| `delete_my_account` | `auth.users` where `id = caller`. Cascades to that student's rows only. Reports about or by them are kept with the link removed, for safety review |

No student can delete another student's friendships, records or account data. The automated tests check this.

## 4. Realtime

- Only **private** channels are used. They are authorised by RLS policies on `realtime.messages`.
- `user:<uuid>`: only that user can subscribe. The database sends a "something changed" nudge with **no student data in the payload**. The client then refetches through the privacy-filtered functions, so a stale or misdirected nudge leaks nothing.
- `room:<uuid>`: Presence only, for members of a lobby or running room. Clients cannot broadcast messages, so there is no chat.
- **Permission changes.** Supabase caches channel permissions for a connection and re-checks them when the client sends a new token, which supabase-js does on refresh. A block or a room exit takes effect on the next data fetch immediately, and on the Realtime channel at the latest when the token refreshes (1 hour by default). The client also leaves the room channel as soon as membership ends. What could leak in that window is only "this person is here now" in a room the person was already in. Recommendation: shorter token lifetime in production.
- Presence: each tab sends a heartbeat every 30 seconds (throttled server-side). A user is shown offline after 120 seconds of silence, and tab close sends a keepalive `go_offline`. Status is per user, not per tab, so several open tabs don't inflate counts. Stale tab rows are cleaned up on the next heartbeat.

## 5. Session and reward integrity

- The client generates the session UUID, and it is the idempotency key. A refresh, a second tab or a retry can't create duplicates.
- Completion needs server-measured elapsed time of at least planned − 5 seconds. Credit is the *planned* length, never a client number.
- 20 coins per verified, non-demo live session. The append-only ledger has a unique (session, reward) constraint, so a reward can never be paid twice.
- Sessions under 5 minutes are demo sessions. They are kept in personal history but excluded from coins, streaks, friends' stats and leaderboards.
- An exclusion constraint prevents overlapping completed sessions, so time can't be double-counted across devices.
- Offline sessions and imported guest history are stored unverified. They count for the student's own history only.

## 6. Rate limits (per student)

username lookups 60/hour · friend requests 20/day · invites created 10/day · invites redeemed 20/hour · reports 10/day · sessions started 200/day · offline sessions 30/day · imports 5/day · rooms 20/day · username changes 5/day. Supabase Auth applies its own limits to sign-in and email sending.

## 7. Privacy by default

- A new account shares nothing. Online status, studying status, weekly minutes, streak, recent records and leaderboard appearance are all off until the student turns them on.
- Friend requests and room invites are allowed by default, and both can be switched off.
- No public directory, no search, no email exposure.
- Students can export their data as JSON, delete their account, sign out of other devices, and see and lift their blocks.
- The report dialog points to Kids Helpline (1800 55 1800) and 000 for immediate danger.
- Parent accounts are not built. `profiles.account_type` and a separate future `parent_links` design are reserved so that parent permissions stay separate from student friendships.

## 8. The Methods course and its AI tutor

- **Progress stays on the device**, in local storage under a separate key for each account.
  It holds the student's typed answers. Anyone who can use that browser profile can read it,
  so a shared computer needs separate browser profiles. Signing out does not delete it.
- **The tutor needs a signed-in account.** The server checks the session with Supabase
  before anything else, and then the limit.
- **The browser is not trusted about the maths.** It names a question type and seed; the
  server rebuilds the question, solution and verdict. A made-up question or a fake "verified
  solution" cannot be sent through it.
- **Replies are checked before they are shown**, for giving the answer away, false maths,
  links and length. These checks lower the risk and do not remove it.
- **Nothing is logged** about what a student wrote, only whether a reply was sent or refused
  and why. A report sends the reply and question, not the account.
- **Distress is handled in the browser**, without the AI: Kids Helpline, Lifeline and 000.
  It matches words, so it can miss some messages and react to others that are harmless.

Live AI is off until a key is added (see `docs/METHODS_COURSE.md`).

## 9. Test evidence

- `supabase/tests/security_test.sql`: 121 checks (all passing) run as anon, a token without a user, and five students. They cover:
  - a schema audit: RLS on every table, search_path on every definer function, no anon execute, no write grants;
  - friends, blocking, reporting, invites, privacy gating, presence;
  - sessions, rewards, offline sync and import;
  - store, rooms, Realtime topic authorisation, export, deletion and rate limits.
- `tests/integration/*.test.ts`: the same flows through the real HTTP and Realtime API with independent clients per identity. They need network access to Supabase, which the build container does not have.

Results are in `docs/LIMITATIONS_AND_READINESS.md` §4. Run locally with `supabase/tests/run_local.sh`.

## 10. Australian compliance questions (for legal advice, not answered here)

Cadence is aimed at secondary students, many under 16. Questions to put to a privacy or online-safety lawyer before launch:

1. **Privacy Act 1988 / APPs.** Does Cadence fall under the Act? The small-business exemption may not apply once it handles children's data at scale or trades in personal information. What privacy policy, collection notices and APP 11 security steps are needed?
2. **Children's Online Privacy Code.** The Code was registered on 10 December 2026 and starts at least 12 months later. Will Cadence be covered as a service "likely to be accessed by children"? What will it require for defaults, consent from parents of under-16s, data minimisation, and direct marketing? It matters most before students' answers are stored on a server.
3. **Social media minimum age (Online Safety Amendment (Social Media Minimum Age) Act 2024, in force since 10 December 2025).** Is a study app with friends, a friends-only leaderboard and shared timers an "age-restricted social media platform"? Or does it fall within an exclusion, such as services whose primary purpose is education? Cadence was designed with no messaging, no public profiles, no feed and no user posts, partly to keep this question open, but that is not a conclusion.
4. **Online Safety Act 2021 and industry codes.** Which codes or standards apply (for example, for "relevant electronic services")? What complaint handling, reporting and response times are expected?
5. **Age assurance and parental consent.** Today sign-up only asks students to confirm they meet the age requirement and have permission where needed. Is that sufficient, or is verifiable parental consent needed for some ages?
6. **Data location and processors.** Supabase region, Google OAuth, and the email provider all need processor terms and a cross-border disclosure assessment (APP 8). The same goes for Anthropic (the Claude API) once live AI is switched on in the Methods course: students' own words about a maths question are sent to it, with no account details (see `docs/METHODS_COURSE.md`).
7. **Retention.** How long should reports, moderation records and deleted-account traces be kept?

Sources: [OAIC Children's Online Privacy Code](https://www.oaic.gov.au/privacy/privacy-registers/privacy-codes/childrens-online-privacy-code), [OAIC exposure draft announcement](https://www.oaic.gov.au/news/media-centre/oaic-releases-exposure-draft-of-the-childrens-online-privacy-code), [eSafety social media age restrictions](https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions), [eSafety FAQs](https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions/faqs), [Supabase Realtime authorization](https://supabase.com/docs/guides/realtime/authorization).
