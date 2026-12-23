-- Cadence database security tests.
--
-- Runs entirely inside one transaction and ends with ROLLBACK, so it leaves no
-- data behind. It acts as real database roles (anon, authenticated) with
-- forged JWT claims, exactly as PostgREST does for each API request, so RLS,
-- grants and function checks are exercised as a browser would hit them.
--
-- Identities (synthetic accounts, emails cadence.test.<name>@example.com):
--   alpha, bravo   become friends
--   charlie        unrelated student (later friends with alpha via invite)
--   delta          gets blocked by alpha
--   echo           second invite redeemer
--
-- Run:  psql "$DATABASE_URL" -f supabase/tests/security_test.sql
--   or paste into the Supabase SQL Editor. The final SELECT lists every check;
--   any row with ok = false is a failure.

begin;

create temp table t_ids (name text primary key, id uuid not null);
insert into t_ids
  select split_part(split_part(email, '@', 1), '.', 3), id from auth.users where email like 'cadence.test.%@example.com';

create temp table t_res (n serial, test text, ok boolean, detail text);
create temp table t_kv (k text primary key, v text);

create function pg_temp.id(p text) returns uuid language sql as $$ select id from t_ids where name = p $$;

-- Run one SQL expression (returning a single jsonb value) as an identity.
-- who: 'anon', 'nobody' (authenticated role, no user id) or a test identity.
create function pg_temp.try(who text, q text) returns jsonb language plpgsql as $$
declare res jsonb; uid uuid := pg_temp.id(who);
begin
  begin
    perform set_config('request.jwt.claims',
      case when who = 'anon' then '{"role":"anon"}'
           when uid is null then '{"role":"authenticated"}'
           else json_build_object('sub', uid, 'role', 'authenticated', 'aud', 'authenticated')::text end, true);
    execute format('set local role %I', case when who = 'anon' then 'anon' else 'authenticated' end);
    execute q into res;
    execute 'set local role none';
    return jsonb_build_object('ok', true, 'v', res);
  exception when others then
    execute 'set local role none';
    return jsonb_build_object('ok', false, 'err', sqlerrm, 'code', sqlstate);
  end;
end $$;

create function pg_temp.check(test text, cond boolean, detail jsonb default null) returns void language sql as $$
  insert into t_res (test, ok, detail) values (test, coalesce(cond, false), detail::text);
$$;

-- Short-hands.
create function pg_temp.rpc(who text, fn text) returns jsonb language sql as $$
  select pg_temp.try(who, format('select to_jsonb(public.%s)', fn));
$$;
create function pg_temp.err(r jsonb) returns text language sql as $$ select r->>'err' $$;
create function pg_temp.val(r jsonb) returns jsonb language sql as $$ select r->'v' $$;

-- Known state: clear any leftovers between the test accounts.
delete from public.friendships where user_low in (select id from t_ids) or user_high in (select id from t_ids);
delete from public.friend_requests where sender_id in (select id from t_ids) or recipient_id in (select id from t_ids);
delete from public.blocks where blocker_id in (select id from t_ids) or blocked_id in (select id from t_ids);
delete from private.rate_events where user_id in (select id from t_ids);

-- =========================================================================
-- 0. Static audit of the deployed schema
-- =========================================================================
select pg_temp.check('audit: every public table has RLS enabled',
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
               where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  (select jsonb_agg(c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity));

select pg_temp.check('audit: every SECURITY DEFINER function pins search_path',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname in ('public', 'private') and p.prosecdef
                 and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')));

select pg_temp.check('audit: every Cadence function is owned by postgres',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname in ('public', 'private') and pg_get_userbyid(p.proowner) <> 'postgres'));

select pg_temp.check('audit: anon can execute no Cadence function',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
               where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')),
  (select jsonb_agg(p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'execute')));

select pg_temp.check('audit: authenticated can execute only the 3 policy helpers in private',
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')) = 3,
  (select jsonb_agg(p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')));

select pg_temp.check('audit: anon and authenticated hold no DELETE/INSERT/TRUNCATE on any public table',
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace, unnest(array['anon', 'authenticated']) r(role)
               where n.nspname = 'public' and c.relkind in ('r', 'p')
                 and (has_table_privilege(r.role, c.oid, 'delete') or has_table_privilege(r.role, c.oid, 'insert')
                      or has_table_privilege(r.role, c.oid, 'truncate'))));

select pg_temp.check('audit: anon cannot read any table in private',
  not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
               where n.nspname = 'private' and c.relkind in ('r', 'p') and has_table_privilege('anon', c.oid, 'select')));

-- =========================================================================
-- 1. Unauthenticated access
-- =========================================================================
select pg_temp.check('anon: cannot call get_friends', pg_temp.rpc('anon', 'get_friends()')->>'ok' = 'false', pg_temp.rpc('anon', 'get_friends()'));
select pg_temp.check('anon: cannot call send_friend_request', pg_temp.rpc('anon', 'send_friend_request(''test_alpha'')')->>'ok' = 'false');
select pg_temp.check('anon: cannot call delete_my_account', pg_temp.rpc('anon', 'delete_my_account()')->>'ok' = 'false');
select pg_temp.check('anon: cannot read profiles', pg_temp.try('anon', 'select to_jsonb(count(*)) from public.profiles')->>'ok' = 'false');
select pg_temp.check('anon: cannot read study_sessions', pg_temp.try('anon', 'select to_jsonb(count(*)) from public.study_sessions')->>'ok' = 'false');
select pg_temp.check('no user id: functions refuse with not_authenticated',
  pg_temp.err(pg_temp.rpc('nobody', 'get_friends()')) = 'not_authenticated');

-- =========================================================================
-- 2. Profiles and onboarding
-- =========================================================================
select pg_temp.check('onboarding: social actions refused before a username exists',
  pg_temp.err(pg_temp.rpc('alpha', 'send_friend_request(''whoever'')')) = 'not_onboarded');
select pg_temp.check('onboarding: age/terms confirmation required on first save',
  pg_temp.err(pg_temp.rpc('alpha', 'save_profile(''test_alpha'', ''Alpha'', ''avatar-1'', false)')) = 'age_confirmation_required');

select pg_temp.check('onboarding: ' || n || ' saves profile', r->>'ok' = 'true', r)
  from (select n, pg_temp.rpc(n, format('save_profile(%L, %L, %L, true)', 'test_' || n, initcap(n), 'avatar-' || i)) r
          from unnest(array['alpha', 'bravo', 'charlie', 'delta', 'echo']) with ordinality u(n, i)) x;

select pg_temp.check('usernames: case-insensitive uniqueness',
  pg_temp.err(pg_temp.rpc('echo', 'save_profile(''TEST_ALPHA'', ''Echo'', ''avatar-2'', true)')) = 'username_taken');
select pg_temp.check('usernames: invalid characters refused',
  pg_temp.err(pg_temp.rpc('echo', 'save_profile(''bad name!'', ''Echo'', ''avatar-2'', true)')) = 'invalid_username');
select pg_temp.check('usernames: availability check sees taken name regardless of case',
  pg_temp.val(pg_temp.rpc('echo', 'username_available(''Test_Bravo'')'))->>'reason' = 'taken',
  pg_temp.rpc('echo', 'username_available(''Test_Bravo'')'));

select pg_temp.check('RLS: a student sees only their own profile row',
  pg_temp.val(pg_temp.try('alpha', 'select to_jsonb(count(*)) from public.profiles'))::int = 1);
select pg_temp.check('RLS: cannot read another student''s privacy settings',
  pg_temp.val(pg_temp.try('alpha', format('select to_jsonb(count(*)) from public.privacy_settings where user_id = %L', pg_temp.id('bravo'))))::int = 0);
select pg_temp.check('RLS: cannot update another student''s preferences',
  pg_temp.val(pg_temp.try('alpha', format('with u as (update public.user_preferences set weekly_goal = 1 where user_id = %L returning 1) select to_jsonb(count(*)) from u', pg_temp.id('bravo'))))::int = 0
  or pg_temp.try('alpha', format('with u as (update public.user_preferences set weekly_goal = 1 where user_id = %L returning 1) select to_jsonb(count(*)) from u', pg_temp.id('bravo')))->>'ok' = 'false');
select pg_temp.check('grants: cannot change own username by direct UPDATE',
  pg_temp.try('alpha', format('with u as (update public.profiles set username = ''hacked'' where id = %L returning 1) select to_jsonb(count(*)) from u', pg_temp.id('alpha')))->>'ok' = 'false');
select pg_temp.check('grants: no student can see any email address via the API schema',
  not exists (select 1 from information_schema.columns where table_schema = 'public' and column_name ilike '%email%'));

-- =========================================================================
-- 3. Friend requests
-- =========================================================================
select pg_temp.check('friends: cannot friend yourself',
  pg_temp.val(pg_temp.rpc('alpha', 'send_friend_request(''test_alpha'')'))->>'status' = 'self');
select pg_temp.check('friends: unknown username gives not_found (no directory)',
  pg_temp.val(pg_temp.rpc('alpha', 'send_friend_request(''nobody_here'')'))->>'status' = 'not_found');
select pg_temp.check('friends: exact username, case-insensitive, sends a request',
  pg_temp.val(pg_temp.rpc('alpha', 'send_friend_request(''  TEST_Bravo '')'))->>'status' = 'sent');
select pg_temp.check('friends: duplicate request refused',
  pg_temp.val(pg_temp.rpc('alpha', 'send_friend_request(''test_bravo'')'))->>'status' = 'already_pending');
select pg_temp.check('friends: only one pending row exists for the pair',
  (select count(*) from public.friend_requests where status = 'pending'
    and sender_id = pg_temp.id('alpha') and recipient_id = pg_temp.id('bravo')) = 1);

insert into t_kv select 'req_ab', id::text from public.friend_requests
  where status = 'pending' and sender_id = pg_temp.id('alpha') and recipient_id = pg_temp.id('bravo');

select pg_temp.check('friends: unrelated student cannot see the request',
  pg_temp.val(pg_temp.try('charlie', 'select to_jsonb(count(*)) from public.friend_requests'))::int = 0);
select pg_temp.check('friends: unrelated student cannot accept someone else''s request',
  pg_temp.err(pg_temp.rpc('charlie', format('respond_friend_request(%L, true)', (select v from t_kv where k = 'req_ab')))) = 'request_not_found');
select pg_temp.check('friends: unrelated student cannot cancel someone else''s request',
  pg_temp.err(pg_temp.rpc('charlie', format('cancel_friend_request(%L)', (select v from t_kv where k = 'req_ab')))) = 'request_not_found');
select pg_temp.check('friends: sender cannot accept their own request',
  pg_temp.err(pg_temp.rpc('alpha', format('respond_friend_request(%L, true)', (select v from t_kv where k = 'req_ab')))) = 'request_not_found');
select pg_temp.check('friends: direct INSERT into friendships refused',
  pg_temp.try('charlie', format('with i as (insert into public.friendships (user_low, user_high) values (%L, %L) returning 1) select to_jsonb(count(*)) from i',
    least(pg_temp.id('charlie'), pg_temp.id('alpha')), greatest(pg_temp.id('charlie'), pg_temp.id('alpha'))))->>'ok' = 'false');
select pg_temp.check('friends: recipient accepts',
  pg_temp.val(pg_temp.rpc('bravo', format('respond_friend_request(%L, true)', (select v from t_kv where k = 'req_ab'))))->>'status' = 'accepted');
select pg_temp.check('friends: both sides see each other',
  pg_temp.val(pg_temp.rpc('alpha', 'get_friends()'))->0->>'username' = 'test_bravo'
  and pg_temp.val(pg_temp.rpc('bravo', 'get_friends()'))->0->>'username' = 'test_alpha');
select pg_temp.check('friends: unrelated student sees no friends',
  jsonb_array_length(pg_temp.val(pg_temp.rpc('charlie', 'get_friends()'))) = 0);
select pg_temp.check('friends: request to an existing friend says already_friends',
  pg_temp.val(pg_temp.rpc('bravo', 'send_friend_request(''test_alpha'')'))->>'status' = 'already_friends');

-- Deletes are scoped to the caller.
select pg_temp.check('delete scope: direct DELETE on friendships refused',
  pg_temp.try('charlie', 'with d as (delete from public.friendships returning 1) select to_jsonb(count(*)) from d')->>'ok' = 'false');
-- Each action runs in its own statement so the follow-up check sees its effects.
insert into t_kv values ('rm', pg_temp.rpc('charlie', format('remove_friend(%L)', pg_temp.id('alpha')))::text);
select pg_temp.check('delete scope: unrelated student''s remove_friend cannot remove alpha-bravo',
  (select v::jsonb from t_kv where k = 'rm')->'v'->>'removed' = 'false'
  and exists (select 1 from public.friendships where user_low = least(pg_temp.id('alpha'), pg_temp.id('bravo'))
                                                 and user_high = greatest(pg_temp.id('alpha'), pg_temp.id('bravo'))));

-- Privacy by default: a friend sees identity only.
select pg_temp.check('privacy default: friend sees no status, minutes, streak or records',
  (select bool_and(f->'status' = 'null'::jsonb and f->'weekly_minutes' = 'null'::jsonb and f->'streak' = 'null'::jsonb
                   and f->'recent_records' = 'null'::jsonb and f->'last_seen_at' = 'null'::jsonb)
     from jsonb_array_elements(pg_temp.val(pg_temp.rpc('alpha', 'get_friends()'))) f));
select pg_temp.check('privacy default: friend not on leaderboard until they opt in',
  not exists (select 1 from jsonb_array_elements(pg_temp.val(pg_temp.rpc('alpha', 'get_leaderboard()'))->'entries') e
               where e->>'username' = 'test_bravo'));

-- Privacy opt-in through the column-limited UPDATE grant on own row.
select pg_temp.check('privacy: student can update own privacy row',
  pg_temp.val(pg_temp.try('bravo', format('with u as (update public.privacy_settings set share_online = true, share_weekly_minutes = true, show_on_leaderboard = true where user_id = %L returning 1) select to_jsonb(count(*)) from u', pg_temp.id('bravo'))))::int = 1);
select pg_temp.check('privacy: heartbeat accepted with a valid tab id',
  pg_temp.rpc('bravo', 'heartbeat(''tab-bravo-0001'', ''studying'')')->>'ok' = 'true');
select pg_temp.check('privacy: heartbeat refuses a made-up status',
  pg_temp.err(pg_temp.rpc('bravo', 'heartbeat(''tab-bravo-0001'', ''invisible'')')) = 'invalid_status');
select pg_temp.check('privacy: sharing online without sharing studying shows only "online"',
  (select f->>'status' = 'online' and f->'studying_since' = 'null'::jsonb
     from jsonb_array_elements(pg_temp.val(pg_temp.rpc('alpha', 'get_friends()'))) f where f->>'username' = 'test_bravo'));
select pg_temp.try('bravo', format('with u as (update public.privacy_settings set share_studying = true where user_id = %L returning 1) select to_jsonb(count(*)) from u', pg_temp.id('bravo')));
select pg_temp.check('privacy opt-in: friend now sees studying status and weekly minutes, still no streak',
  (select f->>'status' = 'studying' and f->'weekly_minutes' <> 'null'::jsonb and f->'streak' = 'null'::jsonb
     from jsonb_array_elements(pg_temp.val(pg_temp.rpc('alpha', 'get_friends()'))) f where f->>'username' = 'test_bravo'));
select pg_temp.check('privacy opt-in: friend appears on leaderboard',
  exists (select 1 from jsonb_array_elements(pg_temp.val(pg_temp.rpc('alpha', 'get_leaderboard()'))->'entries') e
           where e->>'username' = 'test_bravo'));
select pg_temp.check('presence: non-friend cannot read presence rows',
  pg_temp.val(pg_temp.try('charlie', format('select to_jsonb(count(*)) from public.presence where user_id = %L', pg_temp.id('bravo'))))::int = 0);
select pg_temp.check('presence: friend can read the privacy-filtered presence row',
  pg_temp.val(pg_temp.try('alpha', format('select to_jsonb(count(*)) from public.presence where user_id = %L', pg_temp.id('bravo'))))::int = 1);
select pg_temp.check('presence: student cannot read raw per-tab heartbeats',
  pg_temp.try('alpha', 'select to_jsonb(count(*)) from private.presence_tabs')->>'ok' = 'false');
insert into t_kv values ('off', pg_temp.rpc('alpha', 'go_offline(''tab-bravo-0001'')')::text);
select pg_temp.check('presence: go_offline only clears the caller''s own tab',
  (select v::jsonb from t_kv where k = 'off')->>'ok' = 'true'
  and exists (select 1 from private.presence_tabs where user_id = pg_temp.id('bravo') and tab_id = 'tab-bravo-0001'));
select pg_temp.try('bravo', format('with u as (update public.privacy_settings set share_online = false where user_id = %L returning 1) select to_jsonb(count(*)) from u', pg_temp.id('bravo')));
select pg_temp.check('presence: switching sharing off hides status immediately',
  (select f->'status' = 'null'::jsonb from jsonb_array_elements(pg_temp.val(pg_temp.rpc('alpha', 'get_friends()'))) f where f->>'username' = 'test_bravo'));

-- =========================================================================
-- 4. Blocking and reporting
-- =========================================================================
select pg_temp.check('block: delta sends alpha a request',
  pg_temp.val(pg_temp.rpc('delta', 'send_friend_request(''test_alpha'')'))->>'status' = 'sent');
select pg_temp.check('block: alpha blocks delta',
  pg_temp.val(pg_temp.rpc('alpha', format('block_user(%L)', pg_temp.id('delta'))))->>'blocked' = 'true');
select pg_temp.check('block: pending request between them is closed',
  not exists (select 1 from public.friend_requests where status = 'pending'
               and pg_temp.id('delta') in (sender_id, recipient_id) and pg_temp.id('alpha') in (sender_id, recipient_id)));
select pg_temp.check('block: blocked student cannot re-request (and cannot tell they are blocked)',
  pg_temp.val(pg_temp.rpc('delta', 'send_friend_request(''test_alpha'')'))->>'status' = 'not_found');
select pg_temp.check('block: blocked student cannot see the block row',
  pg_temp.val(pg_temp.try('delta', 'select to_jsonb(count(*)) from public.blocks'))::int = 0);
insert into t_kv values ('unb', pg_temp.rpc('delta', format('unblock_user(%L)', pg_temp.id('alpha')))::text);
select pg_temp.check('block: blocked student cannot lift the block',
  exists (select 1 from public.blocks where blocker_id = pg_temp.id('alpha') and blocked_id = pg_temp.id('delta')));
select pg_temp.check('block: cannot block yourself',
  pg_temp.err(pg_temp.rpc('alpha', format('block_user(%L)', pg_temp.id('alpha')))) = 'invalid_user');
select pg_temp.check('report: student can report another student',
  pg_temp.rpc('delta', format('report_user(%L, ''harassment'', ''test'')', pg_temp.id('alpha')))->>'ok' = 'true',
  pg_temp.rpc('delta', format('report_user(%L, ''harassment'', ''test'')', pg_temp.id('alpha'))));
select pg_temp.check('report: reported student cannot see reports about them',
  pg_temp.val(pg_temp.try('alpha', 'select to_jsonb(count(*)) from public.reports'))::int = 0);
select pg_temp.check('report: students cannot read moderation actions',
  pg_temp.try('alpha', 'select to_jsonb(count(*)) from public.moderation_actions')->>'ok' = 'false'
  or pg_temp.val(pg_temp.try('alpha', 'select to_jsonb(count(*)) from public.moderation_actions'))::int = 0);

-- =========================================================================
-- 5. Invites
-- =========================================================================
insert into t_kv values ('invite', pg_temp.val(pg_temp.rpc('alpha', 'create_invite()'))->>'token');
select pg_temp.check('invite: token is 32 url-safe characters', (select v ~ '^[A-Za-z0-9_-]{32}$' from t_kv where k = 'invite'));
select pg_temp.check('invite: only the hash is stored',
  not exists (select 1 from public.friend_invites where encode(token_hash, 'escape') = (select v from t_kv where k = 'invite')));
select pg_temp.check('invite: students cannot list each other''s invites',
  pg_temp.val(pg_temp.try('charlie', 'select to_jsonb(count(*)) from public.friend_invites'))::int = 0);
select pg_temp.check('invite: own invite cannot be redeemed',
  pg_temp.val(pg_temp.rpc('alpha', format('redeem_invite(%L)', (select v from t_kv where k = 'invite'))))->>'status' = 'own_invite');
select pg_temp.check('invite: blocked student cannot use it',
  pg_temp.val(pg_temp.rpc('delta', format('redeem_invite(%L)', (select v from t_kv where k = 'invite'))))->>'status' = 'invalid');
select pg_temp.check('invite: a guessed token is invalid',
  pg_temp.val(pg_temp.rpc('charlie', 'redeem_invite(''AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'')'))->>'status' = 'invalid');
select pg_temp.check('invite: charlie redeems and becomes alpha''s friend',
  pg_temp.val(pg_temp.rpc('charlie', format('redeem_invite(%L)', (select v from t_kv where k = 'invite'))))->>'status' = 'friends');
select pg_temp.check('invite: single use, echo cannot reuse it',
  pg_temp.val(pg_temp.rpc('echo', format('redeem_invite(%L)', (select v from t_kv where k = 'invite'))))->>'status' = 'invalid');

-- =========================================================================
-- 6. Study sessions and rewards
-- =========================================================================
insert into t_kv values ('s1', gen_random_uuid()::text), ('s2', gen_random_uuid()::text), ('s3', gen_random_uuid()::text),
                        ('s4', gen_random_uuid()::text), ('s5', gen_random_uuid()::text);

select pg_temp.check('session: start a 25 minute session',
  pg_temp.val(pg_temp.rpc('alpha', format('start_session(%L, 1500)', (select v from t_kv where k = 's1'))))->>'idempotent' = 'false');
select pg_temp.check('session: start again with same id is idempotent (refresh / second tab)',
  pg_temp.val(pg_temp.rpc('alpha', format('start_session(%L, 1500)', (select v from t_kv where k = 's1'))))->>'idempotent' = 'true');
select pg_temp.check('session: another student cannot claim the same session id',
  pg_temp.err(pg_temp.rpc('bravo', format('start_session(%L, 1500)', (select v from t_kv where k = 's1')))) = 'invalid_session');
select pg_temp.check('session: absurd durations refused',
  pg_temp.err(pg_temp.rpc('alpha', format('start_session(%L, 999999)', gen_random_uuid()))) = 'invalid_duration');
select pg_temp.check('session: early completion is refused by server time',
  pg_temp.val(pg_temp.rpc('alpha', format('complete_session(%L, now() + interval ''1 hour'')', (select v from t_kv where k = 's1'))))->>'status' = 'too_early');
select pg_temp.check('session: another student cannot complete it',
  pg_temp.err(pg_temp.rpc('bravo', format('complete_session(%L)', (select v from t_kv where k = 's1')))) = 'invalid_session');
select pg_temp.check('session: direct UPDATE of a session refused',
  pg_temp.try('alpha', format('with u as (update public.study_sessions set started_at = now() - interval ''2 hours'' where id = %L returning 1) select to_jsonb(count(*)) from u', (select v from t_kv where k = 's1')))->>'ok' = 'false');

-- Simulate 25 real minutes passing (test harness only, as postgres).
update public.study_sessions set started_at = started_at - interval '1500 seconds' where id = (select v::uuid from t_kv where k = 's1');

select pg_temp.check('session: completes after the full time, 20 coins',
  pg_temp.val(pg_temp.rpc('alpha', format('complete_session(%L)', (select v from t_kv where k = 's1'))))->>'coins_awarded' = '20');
insert into t_kv values ('c2', pg_temp.rpc('alpha', format('complete_session(%L)', (select v from t_kv where k = 's1')))::text);
select pg_temp.check('session: completing twice gives no extra reward',
  (select v::jsonb from t_kv where k = 'c2')->'v'->>'status' = 'already_completed'
  and (select count(*) from public.coin_ledger where session_id = (select v::uuid from t_kv where k = 's1')) = 1
  and (select count(*) from public.vinyl_records where session_id = (select v::uuid from t_kv where k = 's1')) = 1);
select pg_temp.check('session: direct INSERT into coin_ledger refused',
  pg_temp.try('alpha', format('with i as (insert into public.coin_ledger (user_id, delta, reason) values (%L, 9999, ''session_reward'') returning 1) select to_jsonb(count(*)) from i', pg_temp.id('alpha')))->>'ok' = 'false');
select pg_temp.check('session: other students cannot read alpha''s sessions or records',
  pg_temp.val(pg_temp.try('bravo', format('select to_jsonb(count(*)) from public.study_sessions where user_id = %L', pg_temp.id('alpha'))))::int = 0
  and pg_temp.val(pg_temp.try('bravo', format('select to_jsonb(count(*)) from public.vinyl_records where user_id = %L', pg_temp.id('alpha'))))::int = 0);

-- Demo session: under 5 minutes.
select pg_temp.rpc('alpha', format('start_session(%L, 60)', (select v from t_kv where k = 's2')));
update public.study_sessions set started_at = started_at - interval '3000 seconds' where id = (select v::uuid from t_kv where k = 's2');
-- Ends well before session 1 so the no-overlap rule doesn't apply.
select pg_temp.check('demo session: completes but earns no coins',
  pg_temp.val(pg_temp.rpc('alpha', format('complete_session(%L, now() - interval ''2900 seconds'')', (select v from t_kv where k = 's2'))))->>'coins_awarded' = '0'
  and (select is_demo from public.study_sessions where id = (select v::uuid from t_kv where k = 's2')));

-- One active session per user.
select pg_temp.rpc('alpha', format('start_session(%L, 1500)', (select v from t_kv where k = 's3')));
select pg_temp.rpc('alpha', format('start_session(%L, 1500)', (select v from t_kv where k = 's4')));
select pg_temp.check('session: starting a new one abandons the old (one active per user)',
  (select count(*) from public.study_sessions where user_id = pg_temp.id('alpha') and status = 'active') = 1
  and (select status::text from public.study_sessions where id = (select v::uuid from t_kv where k = 's3')) = 'abandoned');

-- Offline reconciliation.
select pg_temp.check('offline: future-dated session rejected',
  pg_temp.val(pg_temp.rpc('alpha', format('record_offline_session(%L, 1500, now() + interval ''1 hour'', now() + interval ''90 minutes'')', gen_random_uuid())))->>'reason' = 'future');
select pg_temp.check('offline: shorter than planned rejected',
  pg_temp.val(pg_temp.rpc('alpha', format('record_offline_session(%L, 1500, now() - interval ''10 minutes'', now())', gen_random_uuid())))->>'reason' = 'too_short');
select pg_temp.check('offline: overlap with a completed live session rejected',
  pg_temp.val(pg_temp.rpc('alpha', format('record_offline_session(%L, 1500, now() - interval ''1600 seconds'', now() - interval ''20 seconds'')', gen_random_uuid())))->>'reason' = 'overlap');
insert into t_kv values ('off5', pg_temp.rpc('alpha', format('record_offline_session(%L, 1500, now() - interval ''5 hours'', now() - interval ''4 hours 30 minutes'')', (select v from t_kv where k = 's5')))::text);
select pg_temp.check('offline: plausible session accepted, unverified, no coins',
  (select v::jsonb from t_kv where k = 'off5')->'v'->>'coins_awarded' = '0'
  and not (select verified from public.study_sessions where id = (select v::uuid from t_kv where k = 's5')));

-- Guest history import.
select pg_temp.check('import: seed/demo entries skipped, real entry imported',
  pg_temp.val(pg_temp.rpc('bravo', format('import_local_history(%L::jsonb)', jsonb_build_array(
    jsonb_build_object('ref', 'seed-1', 'minutes', 45, 'earned_at', extract(epoch from now() - interval '2 days') * 1000),
    jsonb_build_object('ref', 'r-local-1', 'minutes', 45, 'earned_at', extract(epoch from now() - interval '2 days') * 1000),
    jsonb_build_object('ref', 'r-local-2', 'minutes', 1, 'earned_at', extract(epoch from now() - interval '2 days') * 1000)))))
  = '{"imported": 1, "skipped": 2}'::jsonb);
select pg_temp.check('import: re-running is idempotent',
  pg_temp.val(pg_temp.rpc('bravo', format('import_local_history(%L::jsonb)', jsonb_build_array(
    jsonb_build_object('ref', 'r-local-1', 'minutes', 45, 'earned_at', extract(epoch from now() - interval '2 days') * 1000)))))
  = '{"imported": 0, "skipped": 1}'::jsonb);
select pg_temp.check('import: imported history earns no coins',
  not exists (select 1 from public.coin_ledger c join public.study_sessions s on s.id = c.session_id
               where s.user_id = pg_temp.id('bravo') and s.source = 'imported'));

-- Store.
select pg_temp.check('store: cannot buy beyond balance',
  pg_temp.val(pg_temp.rpc('bravo', 'purchase_item(''theme-tokyo-dusk'')'))->>'status' = 'insufficient',
  pg_temp.rpc('bravo', 'purchase_item(''theme-tokyo-dusk'')'));
select pg_temp.check('store: cannot equip an item you do not own',
  pg_temp.err(pg_temp.rpc('bravo', 'equip_item(''theme-tokyo-dusk'')')) = 'not_owned');

-- =========================================================================
-- 7. Shared study rooms
-- =========================================================================
select pg_temp.check('rooms: cannot invite a non-friend or blocked student',
  pg_temp.err(pg_temp.rpc('alpha', format('create_room(''Maths'', 1500, array[%L, %L]::uuid[])', pg_temp.id('delta'), pg_temp.id('echo')))) = 'no_eligible_invitees');
insert into t_kv values ('room', pg_temp.val(pg_temp.rpc('alpha', format('create_room(''Maths'', 1500, array[%L]::uuid[])', pg_temp.id('bravo'))))->>'room_id');
select pg_temp.check('rooms: friend can be invited', (select v from t_kv where k = 'room') is not null);
select pg_temp.check('rooms: unrelated student cannot see the room',
  pg_temp.val(pg_temp.try('echo', format('select to_jsonb(count(*)) from public.study_rooms where id = %L', (select v from t_kv where k = 'room'))))::int = 0);
select pg_temp.check('rooms: invitee can see the room',
  pg_temp.val(pg_temp.try('bravo', format('select to_jsonb(count(*)) from public.study_rooms where id = %L', (select v from t_kv where k = 'room'))))::int = 1);
select pg_temp.check('rooms: invitee cannot start the host''s room',
  pg_temp.rpc('bravo', format('start_room(%L)', (select v from t_kv where k = 'room')))->>'ok' = 'false');
select pg_temp.check('rooms: outsider cannot join a room by id',
  pg_temp.rpc('echo', format('respond_room_invite(%L, true)', (select v from t_kv where k = 'room')))->>'ok' = 'false');
select pg_temp.check('rooms: rejects HTML in titles',
  pg_temp.err(pg_temp.rpc('alpha', format('create_room(''<script>'', 1500, array[%L]::uuid[])', pg_temp.id('bravo')))) = 'invalid_title');

-- =========================================================================
-- 8. Realtime channel authorisation (policy on realtime.messages)
-- =========================================================================
create function pg_temp.can_listen(who text, topic text) returns boolean language sql as $$
  select (pg_temp.try(who, format(
    $q$select to_jsonb(set_config('realtime.topic', %L, true) is not null
       and ((select realtime.topic()) = 'user:' || (select auth.uid())::text or private.is_room_topic_member((select realtime.topic()))))$q$, topic))->'v')::boolean
$$;
select pg_temp.check('realtime: student can listen on their own user channel', pg_temp.can_listen('alpha', 'user:' || pg_temp.id('alpha')));
select pg_temp.check('realtime: student cannot listen on a friend''s user channel', not pg_temp.can_listen('alpha', 'user:' || pg_temp.id('bravo')));
select pg_temp.check('realtime: invited friend can join the room channel', pg_temp.can_listen('bravo', 'room:' || (select v from t_kv where k = 'room')));
select pg_temp.check('realtime: outsider cannot join the room channel', not pg_temp.can_listen('echo', 'room:' || (select v from t_kv where k = 'room')));
select pg_temp.check('realtime: malformed topic refused', not pg_temp.can_listen('alpha', 'room:'' or 1=1 --'));
select pg_temp.check('realtime: policies installed on realtime.messages',
  (select count(*) from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname like 'cadence_%') = 2);
-- Blocking removes room access immediately.
select pg_temp.rpc('bravo', format('block_user(%L)', pg_temp.id('alpha')));
select pg_temp.check('realtime: after a block the blocked member loses the room channel',
  not pg_temp.can_listen('bravo', 'room:' || (select v from t_kv where k = 'room')));

-- =========================================================================
-- 9. Data export and account deletion
-- =========================================================================
select pg_temp.check('export: contains own data and no other student''s sessions',
  pg_temp.val(pg_temp.rpc('alpha', 'export_my_data()')) ? 'profile'
  and not exists (select 1 from jsonb_array_elements(pg_temp.val(pg_temp.rpc('alpha', 'export_my_data()'))->'study_sessions') s
                   where s->>'user_id' <> pg_temp.id('alpha')::text));
select pg_temp.check('export: never includes another student''s email',
  pg_temp.val(pg_temp.rpc('alpha', 'export_my_data()'))::text not like '%cadence.test.bravo%');
insert into t_kv values ('del', pg_temp.rpc('echo', 'delete_my_account()')::text);
select pg_temp.check('delete: account deletion takes no target and removes only the caller',
  (select v::jsonb from t_kv where k = 'del')->>'ok' = 'true'
  and not exists (select 1 from auth.users where id = pg_temp.id('echo'))
  and (select count(*) from auth.users where id in (pg_temp.id('alpha'), pg_temp.id('bravo'), pg_temp.id('charlie'), pg_temp.id('delta'))) = 4);
select pg_temp.check('delete: removed account''s profile and data are gone',
  not exists (select 1 from public.profiles where id = pg_temp.id('echo'))
  and not exists (select 1 from public.privacy_settings where user_id = pg_temp.id('echo')));

-- =========================================================================
-- 10. Rate limits
-- =========================================================================
select pg_temp.check('rate limit: username lookups capped at 60 per hour',
  (select pg_temp.err(r) from (select pg_temp.rpc('charlie', 'send_friend_request(''nobody_here'')') r from generate_series(1, 70)) x
    where pg_temp.err(r) is not null limit 1) = 'rate_limited');
select pg_temp.check('tutor: needs a signed-in student', pg_temp.err(pg_temp.rpc('anon', 'tutor_take()')) is not null);
select pg_temp.check('tutor: refuses an unknown kind', pg_temp.err(pg_temp.rpc('charlie', 'tutor_take(''anything'')')) = 'unknown_kind');
select pg_temp.check('tutor: allows 12 replies in a minute, then stops',
  (select count(*) filter (where (r->>'ok')::boolean) = 12 and count(*) filter (where pg_temp.err(r) = 'rate_limited') = 3
     from (select pg_temp.rpc('charlie', 'tutor_take()') r from generate_series(1, 15)) x));
select pg_temp.check('tutor: one student''s limit does not affect another', (pg_temp.rpc('bravo', 'tutor_take()')->>'ok')::boolean);
select pg_temp.check('tutor: a report still goes through when replies are used up', (pg_temp.rpc('charlie', 'tutor_take(''report'')')->>'ok')::boolean);

select (select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' from t_res) as summary,
       n, ok, test, detail
  from t_res order by ok, n;

rollback;
