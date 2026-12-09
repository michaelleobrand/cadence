-- Cadence database maintenance tests.
--
-- Checks that the internal tables in the private schema are sealed off from clients, and
-- that the nightly clean-up (private.run_cleanups, scheduled with pg_cron) removes only
-- rows nothing reads any more.
--
-- Runs inside one transaction and ends with ROLLBACK, so it leaves no data behind. Needs the
-- test accounts cadence.test.{alpha,bravo}@example.com. Output has the same shape as
-- security_test.sql: any row with ok = false is a failure.
--
-- Run:  psql "$DATABASE_URL" -f supabase/tests/maintenance_test.sql

begin;

create temp table t_ids (name text primary key, id uuid not null);
insert into t_ids
  select split_part(split_part(email, '@', 1), '.', 3), id from auth.users where email like 'cadence.test.%@example.com';
create temp table t_res (n serial, test text, ok boolean, detail text);
create temp table t_kv (k text primary key, v text);
create temp table t_inv (label text primary key, id uuid not null);

create function pg_temp.id(p text) returns uuid language sql as $$ select id from t_ids where name = p $$;
create function pg_temp.check(test text, cond boolean, detail jsonb default null) returns void language sql as $$
  insert into t_res (test, ok, detail) values (test, coalesce(cond, false), detail::text);
$$;
-- Run one SQL expression as a signed-in student, the way PostgREST does for an API request.
create function pg_temp.as_student(who text, q text) returns jsonb language plpgsql as $$
declare res jsonb;
begin
  begin
    perform set_config('request.jwt.claims',
      json_build_object('sub', pg_temp.id(who), 'role', 'authenticated', 'aud', 'authenticated')::text, true);
    set local role authenticated;
    execute q into res;
    reset role;
    return jsonb_build_object('ok', true, 'v', res);
  exception when others then
    reset role;
    return jsonb_build_object('ok', false, 'err', sqlerrm, 'code', sqlstate);
  end;
end $$;

-- =========================================================================
-- 1. Internal tables are sealed off
-- =========================================================================
select pg_temp.check('internal: every table in the private schema has RLS enabled',
  not exists (select 1 from pg_class c where c.relnamespace = 'private'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity),
  (select jsonb_agg(c.relname) from pg_class c where c.relnamespace = 'private'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity));

select pg_temp.check('internal: anon and authenticated hold no table privileges in the private schema',
  not exists (select 1 from pg_class c
                cross join (values ('anon'), ('authenticated')) r(role)
                cross join (values ('select'), ('insert'), ('update'), ('delete')) p(priv)
               where c.relnamespace = 'private'::regnamespace and c.relkind in ('r', 'p')
                 and has_table_privilege(r.role, c.oid, p.priv)));

select pg_temp.check('internal: anon cannot use the private schema',
  not has_schema_privilege('anon', 'private', 'usage'));

-- Signed-in users need the schema only for the helpers that RLS policies call.
select pg_temp.check('internal: signed-in users can run only the three RLS policy helpers in the private schema',
  (select coalesce(jsonb_agg(p.proname order by p.proname), '[]'::jsonb) from pg_proc p
    where p.pronamespace = 'private'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute'))
  = '["are_friends", "is_room_member", "is_room_topic_member"]'::jsonb,
  (select jsonb_agg(p.proname order by p.proname) from pg_proc p
    where p.pronamespace = 'private'::regnamespace and has_function_privilege('authenticated', p.oid, 'execute')));

select pg_temp.check('internal: the clean-up function is not executable by anon or authenticated',
  not has_function_privilege('anon', 'private.run_cleanups()', 'execute')
  and not has_function_privilege('authenticated', 'private.run_cleanups()', 'execute'));

insert into t_kv values ('student_call', pg_temp.as_student('alpha', 'select private.run_cleanups()')::text);
select pg_temp.check('internal: a signed-in student calling the clean-up is refused',
  (select v::jsonb from t_kv where k = 'student_call')->>'code' = '42501',
  (select v::jsonb from t_kv where k = 'student_call'));

insert into t_kv values ('student_read', pg_temp.as_student('alpha', 'select to_jsonb(count(*)) from private.rate_events')::text);
select pg_temp.check('internal: a signed-in student cannot read rate limit events',
  (select v::jsonb from t_kv where k = 'student_read')->>'code' = '42501',
  (select v::jsonb from t_kv where k = 'student_read'));

-- =========================================================================
-- 2. Nightly clean-up
-- =========================================================================
select pg_temp.check('cleanup: the nightly job is scheduled and active',
  exists (select 1 from cron.job where jobname = 'cadence-nightly-cleanup' and schedule = '30 16 * * *'
            and active and command like '%private.run_cleanups()%'));

-- Known state for the two people used below, then old and recent rows of every kind.
delete from private.presence_tabs where user_id in (pg_temp.id('alpha'), pg_temp.id('bravo'));

insert into private.rate_events (user_id, action, created_at) values
  (pg_temp.id('alpha'), 'zz_test_old', now() - interval '4 days'),
  (pg_temp.id('alpha'), 'zz_test_recent', now() - interval '2 days');

insert into private.presence_tabs (user_id, tab_id, status, last_seen_at) values
  (pg_temp.id('alpha'), 'zz-test-stale-older', 'online', now() - interval '3 days'),
  (pg_temp.id('alpha'), 'zz-test-stale-newest', 'online', now() - interval '2 days'),
  (pg_temp.id('bravo'), 'zz-test-only-tab', 'online', now() - interval '5 days');

with ins as (
  insert into public.friend_invites (inviter_id, token_hash, created_at, expires_at, revoked_at, max_uses, use_count)
  select pg_temp.id('alpha'), sha256(gen_random_uuid()::text::bytea), v.created, v.expires, v.revoked, 1, v.used
    from (values
      ('expired_long_ago',  now() - interval '60 days', now() - interval '40 days', null::timestamptz,         0),
      ('expired_recently',  now() - interval '10 days', now() - interval '3 days',  null,                      0),
      ('revoked_long_ago',  now() - interval '50 days', now() + interval '1 day',   now() - interval '31 days', 0),
      ('revoked_recently',  now() - interval '2 days',  now() + interval '5 days',  now() - interval '1 day',   0),
      ('used_up_long_ago',  now() - interval '40 days', now() + interval '1 day',   null,                      1),
      ('live',              now(),                      now() + interval '7 days',  null,                      0)
    ) v(label, created, expires, revoked, used)
  returning id, created_at, expires_at, revoked_at, use_count
)
insert into t_inv
  select case
    when i.expires_at < now() - interval '30 days' then 'expired_long_ago'
    when i.expires_at < now() and i.revoked_at is null then 'expired_recently'
    when i.revoked_at < now() - interval '30 days' then 'revoked_long_ago'
    when i.revoked_at is not null then 'revoked_recently'
    when i.use_count = 1 then 'used_up_long_ago'
    else 'live' end, i.id
  from ins i;

-- Explicit negative run ids: only pg_cron itself may use its run id sequence.
insert into cron.job_run_details (jobid, runid, database, username, command, status, return_message, start_time, end_time) values
  (0, -901, 'postgres', 'postgres', 'select 1 /* zz_test_old */', 'succeeded', '1 row', now() - interval '8 days', now() - interval '8 days'),
  (0, -902, 'postgres', 'postgres', 'select 1 /* zz_test_recent */', 'succeeded', '1 row', now() - interval '1 day', now() - interval '1 day');

insert into public.study_rooms (host_id, title, planned_seconds, status, starts_at, ends_at, created_at) values
  (pg_temp.id('alpha'), 'zz test overdue room', 300, 'running', now() - interval '20 minutes', now() - interval '15 minutes', now() - interval '25 minutes'),
  (pg_temp.id('alpha'), 'zz test current room', 300, 'running', now() - interval '1 minute', now() + interval '4 minutes', now() - interval '2 minutes'),
  (pg_temp.id('alpha'), 'zz test stale lobby', 300, 'lobby', null, null, now() - interval '7 hours');

insert into t_kv values ('result', private.run_cleanups()::text);

select pg_temp.check('cleanup: ends rooms whose time ran out and cancels lobbies open for 6 hours, leaves running rooms',
  (select status from public.study_rooms where title = 'zz test overdue room') = 'ended'
  and (select status from public.study_rooms where title = 'zz test stale lobby') = 'cancelled'
  and (select status from public.study_rooms where title = 'zz test current room') = 'running');

select pg_temp.check('cleanup: removes rate limit events older than 3 days',
  not exists (select 1 from private.rate_events where action = 'zz_test_old'));
select pg_temp.check('cleanup: keeps rate limit events from the last 3 days',
  exists (select 1 from private.rate_events where action = 'zz_test_recent'));
select pg_temp.check('cleanup: removes stale presence tabs that have a newer one',
  not exists (select 1 from private.presence_tabs where tab_id = 'zz-test-stale-older'));
select pg_temp.check('cleanup: keeps each person''s newest presence tab, so "last seen" still works',
  exists (select 1 from private.presence_tabs where tab_id = 'zz-test-stale-newest')
  and exists (select 1 from private.presence_tabs where tab_id = 'zz-test-only-tab'));
select pg_temp.check('cleanup: removes invites that expired, were revoked or were used up over 30 days ago',
  (select count(*) from t_inv where label in ('expired_long_ago', 'revoked_long_ago', 'used_up_long_ago')) = 3
  and not exists (select 1 from public.friend_invites f join t_inv t on t.id = f.id
                   where t.label in ('expired_long_ago', 'revoked_long_ago', 'used_up_long_ago')));
select pg_temp.check('cleanup: keeps live, recently expired and recently revoked invites',
  (select count(*) from public.friend_invites f join t_inv t on t.id = f.id
    where t.label in ('expired_recently', 'revoked_recently', 'live')) = 3);
select pg_temp.check('cleanup: prunes pg_cron run history older than 7 days, keeps the last week',
  not exists (select 1 from cron.job_run_details where command like '%zz_test_old%')
  and exists (select 1 from cron.job_run_details where command like '%zz_test_recent%'));
select pg_temp.check('cleanup: reports how many rows of each kind it removed',
  ((select v::jsonb from t_kv where k = 'result')->>'rate_events')::int >= 1
  and ((select v::jsonb from t_kv where k = 'result')->>'presence_tabs')::int >= 1
  and ((select v::jsonb from t_kv where k = 'result')->>'friend_invites')::int >= 3
  and ((select v::jsonb from t_kv where k = 'result')->>'cron_history')::int >= 1,
  (select v::jsonb from t_kv where k = 'result'));

select (select count(*) filter (where ok) || ' passed, ' || count(*) filter (where not ok) || ' failed' from t_res) as summary,
       n, ok, test, detail
  from t_res order by ok, n;

rollback;
