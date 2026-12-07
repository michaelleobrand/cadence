-- Cadence social backend: study sessions, rewards, store, rooms, data rights, privileges.

-- ---------------------------------------------------------------------------
-- Study sessions and rewards
-- ---------------------------------------------------------------------------
create or replace function public.start_session(p_id uuid, p_planned_seconds int, p_room_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user(false);
  s public.study_sessions; r public.study_rooms;
  planned int := p_planned_seconds; start_at timestamptz := now();
begin
  if p_id is null then raise exception 'invalid_session' using errcode = 'P0001'; end if;
  select * into s from public.study_sessions where id = p_id;
  if s.id is not null then
    if s.user_id <> uid then raise exception 'invalid_session' using errcode = 'P0001'; end if;
    return jsonb_build_object('session', private.session_json(s), 'server_now', now(), 'idempotent', true);
  end if;
  perform private.rate_limit('session_start', 200, interval '1 day');
  if p_room_id is not null then
    perform private.expire_rooms();
    select r2.* into r from public.study_rooms r2 join public.study_room_members m on m.room_id = r2.id
     where r2.id = p_room_id and m.user_id = uid and m.state = 'joined' and r2.status = 'running';
    if r.id is null then raise exception 'room_not_running' using errcode = 'P0001'; end if;
    start_at := greatest(now(), r.starts_at);
    planned := floor(extract(epoch from (r.ends_at - start_at)))::int;
    if planned < (case when r.planned_seconds < 300 then 3 else 300 end) then
      raise exception 'room_ended' using errcode = 'P0001';
    end if;
    -- A real room never turns into a demo session for a late joiner.
  elsif planned is null or planned < 5 or planned > 10800 then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;
  update public.study_sessions set status = 'abandoned', ended_at = now() where user_id = uid and status = 'active';
  insert into public.study_sessions (id, user_id, room_id, source, status, planned_seconds, started_at)
    values (p_id, uid, p_room_id, 'live', 'active', planned, start_at) returning * into s;
  if p_room_id is not null then
    update public.study_room_members set session_id = p_id where room_id = p_room_id and user_id = uid;
    perform private.notify_room(p_room_id);
  end if;
  return jsonb_build_object('session', private.session_json(s), 'server_now', now(), 'idempotent', false);
end $$;

-- Completion is checked against server time only: the session must have been
-- running (by the server's clock) for at least its planned length. Credit is the
-- planned length, never a client-supplied duration. Idempotent per session id.
create or replace function public.complete_session(p_id uuid, p_client_completed_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user(false);
  s public.study_sessions; rec public.vinyl_records; ps public.privacy_settings;
  elapsed numeric; done_at timestamptz; coins int := 0;
begin
  select * into s from public.study_sessions where id = p_id and user_id = uid for update;
  if s.id is null then raise exception 'invalid_session' using errcode = 'P0001'; end if;
  if s.status = 'completed' then
    select * into rec from public.vinyl_records where session_id = s.id;
    return jsonb_build_object('status', 'already_completed', 'session', private.session_json(s), 'record', private.record_json(rec),
      'coins_awarded', 0, 'server_now', now());
  end if;
  if s.status <> 'active' then
    return jsonb_build_object('status', 'not_active', 'session', private.session_json(s), 'server_now', now());
  end if;
  elapsed := extract(epoch from (now() - s.started_at));
  if elapsed < s.planned_seconds - 5 then
    return jsonb_build_object('status', 'too_early', 'remaining_seconds', ceil(s.planned_seconds - elapsed), 'server_now', now());
  end if;
  done_at := least(now(), greatest(s.started_at + make_interval(secs => s.planned_seconds),
                                   coalesce(p_client_completed_at, now())));
  begin
    update public.study_sessions set status = 'completed', completed_at = done_at, ended_at = now(),
      credited_seconds = planned_seconds, verified = true
     where id = s.id returning * into s;
  exception when exclusion_violation then
    update public.study_sessions set status = 'abandoned', ended_at = now() where id = s.id returning * into s;
    return jsonb_build_object('status', 'overlap', 'session', private.session_json(s), 'server_now', now());
  end;
  rec := private.award_record(s);
  if not s.is_demo then
    insert into public.coin_ledger (user_id, delta, reason, session_id) values (uid, 20, 'session_reward', s.id)
      on conflict do nothing;
    if found then coins := 20; end if;
  end if;
  if s.room_id is not null then
    update public.study_room_members set state = 'completed' where room_id = s.room_id and user_id = uid and state = 'joined';
    perform private.notify_room(s.room_id);
  end if;
  select * into ps from public.privacy_settings where user_id = uid;
  if not s.is_demo and (ps.share_records or ps.share_weekly_minutes or ps.share_streak or ps.show_on_leaderboard) then
    perform private.notify_friends(uid, 'activity');
  end if;
  return jsonb_build_object('status', 'completed', 'session', private.session_json(s), 'record', private.record_json(rec),
    'coins_awarded', coins, 'server_now', now());
end $$;

create or replace function public.end_session(p_id uuid, p_reason text default 'stopped') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); s public.study_sessions;
begin
  if p_reason not in ('stopped', 'skipped') then raise exception 'invalid_reason' using errcode = 'P0001'; end if;
  update public.study_sessions set status = 'stopped', ended_at = now()
   where id = p_id and user_id = uid and status = 'active' returning * into s;
  if s.id is null then
    select * into s from public.study_sessions where id = p_id and user_id = uid;
    if s.id is null then raise exception 'invalid_session' using errcode = 'P0001'; end if;
  elsif s.room_id is not null then
    update public.study_room_members set state = 'left', responded_at = now() where room_id = s.room_id and user_id = uid and state = 'joined';
    perform private.notify_room(s.room_id);
  end if;
  return jsonb_build_object('status', s.status, 'session', private.session_json(s), 'server_now', now());
end $$;

-- Reconciliation for a session timed entirely offline. Plausibility checks only,
-- so it is stored unverified: it counts toward personal history and streaks, but
-- earns no coins and never counts on leaderboards or friends' weekly minutes.
create or replace function public.record_offline_session(p_id uuid, p_planned_seconds int, p_client_started_at timestamptz, p_client_completed_at timestamptz)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user(false);
  s public.study_sessions; rec public.vinyl_records;
  done_at timestamptz; tz text := private.user_tz(uid); day_total int;
begin
  select * into s from public.study_sessions where id = p_id;
  if s.id is not null then
    if s.user_id <> uid then raise exception 'invalid_session' using errcode = 'P0001'; end if;
    select * into rec from public.vinyl_records where session_id = s.id;
    return jsonb_build_object('status', case when s.status = 'completed' then 'already_completed' else s.status::text end,
      'session', private.session_json(s), 'record', private.record_json(rec), 'server_now', now());
  end if;
  perform private.rate_limit('offline_session', 30, interval '1 day');
  if p_planned_seconds is null or p_planned_seconds < 5 or p_planned_seconds > 10800
     or p_client_started_at is null or p_client_completed_at is null then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;
  if p_client_completed_at > now() + interval '2 minutes' then return jsonb_build_object('status', 'rejected', 'reason', 'future'); end if;
  if p_client_started_at < now() - interval '7 days' then return jsonb_build_object('status', 'rejected', 'reason', 'too_old'); end if;
  if extract(epoch from (p_client_completed_at - p_client_started_at)) < p_planned_seconds - 5 then
    return jsonb_build_object('status', 'rejected', 'reason', 'too_short');
  end if;
  done_at := least(p_client_completed_at, now());
  select coalesce(sum(credited_seconds), 0) into day_total from public.study_sessions
   where user_id = uid and source = 'offline' and status = 'completed'
     and (completed_at at time zone tz)::date = (done_at at time zone tz)::date;
  if day_total + p_planned_seconds > 6 * 3600 then
    return jsonb_build_object('status', 'rejected', 'reason', 'offline_daily_cap');
  end if;
  begin
    insert into public.study_sessions (id, user_id, source, status, planned_seconds, started_at, completed_at, ended_at, credited_seconds, verified)
    values (p_id, uid, 'offline', 'completed', p_planned_seconds, done_at - make_interval(secs => p_planned_seconds), done_at, now(), p_planned_seconds, false)
    returning * into s;
  exception when exclusion_violation then
    return jsonb_build_object('status', 'rejected', 'reason', 'overlap');
  end;
  rec := private.award_record(s);
  return jsonb_build_object('status', 'completed', 'session', private.session_json(s), 'record', private.record_json(rec),
    'coins_awarded', 0, 'server_now', now());
end $$;

-- One-time, idempotent transfer of genuine guest history. Each local session id
-- can be imported once per account (unique on user_id + client_ref). Seeded demo
-- entries ("seed-*"), demo-length sessions and implausible values are skipped.
create or replace function public.import_local_history(p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user(false);
  item jsonb; ref text; mins int; earned timestamptz; sid uuid; s public.study_sessions;
  imported int := 0; skipped int := 0;
begin
  perform private.rate_limit('import', 5, interval '1 day');
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then
    raise exception 'invalid_import' using errcode = 'P0001';
  end if;
  for item in select * from jsonb_array_elements(p_items) loop
    begin
      ref := item->>'ref';
      mins := (item->>'minutes')::int;
      earned := to_timestamp((item->>'earned_at')::double precision / 1000.0);
      if ref is null or char_length(ref) > 64 or ref like 'seed-%' or ref like 'r-seed-%'
         or mins is null or mins < 5 or mins > 180
         or earned > now() or earned < now() - interval '400 days' then
        skipped := skipped + 1;
        continue;
      end if;
      sid := gen_random_uuid();
      insert into public.study_sessions (id, user_id, source, status, planned_seconds, started_at, completed_at, ended_at, credited_seconds, verified, client_ref)
      values (sid, uid, 'imported', 'completed', mins * 60, earned - make_interval(mins => mins), earned, now(), mins * 60, false, ref)
      on conflict (user_id, client_ref) do nothing
      returning * into s;
      if s.id is null or s.id <> sid then
        skipped := skipped + 1;
      else
        perform private.award_record(s);
        imported := imported + 1;
      end if;
      s := null;
    exception when others then
      skipped := skipped + 1;
    end;
  end loop;
  return jsonb_build_object('imported', imported, 'skipped', skipped);
end $$;

create or replace function public.get_my_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); tz text := private.user_tz(uid); week_from timestamptz := private.week_start_at(uid);
begin
  return jsonb_build_object(
    'profile', (select jsonb_build_object('id', id, 'username', username, 'display_name', display_name, 'avatar_key', avatar_key,
                 'onboarded_at', onboarded_at, 'created_at', created_at) from public.profiles where id = uid),
    'preferences', (select to_jsonb(p) - 'user_id' from public.user_preferences p where user_id = uid),
    'privacy', (select to_jsonb(p) - 'user_id' from public.privacy_settings p where user_id = uid),
    'coins', (select coalesce(sum(delta), 0) from public.coin_ledger where user_id = uid),
    'streak', private.streak(uid, true),
    'last_study_date', (select max((completed_at at time zone tz)::date) from public.study_sessions
                         where user_id = uid and status = 'completed' and not is_demo),
    'week_start', week_from,
    'week_minutes_verified', private.minutes_since(uid, week_from, true),
    'records', coalesce((select jsonb_agg(private.record_json(r) order by r.earned_at)
                 from (select * from public.vinyl_records where user_id = uid order by earned_at desc limit 120) r), '[]'::jsonb),
    'session_log', coalesce((select jsonb_agg(jsonb_build_object('date', (completed_at at time zone tz)::date, 'minutes', round(credited_seconds / 60.0)::int,
                     'session_id', id, 'source', source, 'is_demo', is_demo) order by completed_at)
                 from public.study_sessions where user_id = uid and status = 'completed' and completed_at > now() - interval '120 days'), '[]'::jsonb),
    'owned', coalesce((select jsonb_agg(item_id) from public.user_items where user_id = uid), '[]'::jsonb),
    'active_session', (select private.session_json(s) from public.study_sessions s where user_id = uid and status = 'active'),
    'server_now', now()
  );
end $$;

create or replace function public.purchase_item(p_item_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); it public.store_items; bal int;
begin
  perform 1 from public.profiles where id = uid for update;   -- serialise spending per user
  select * into it from public.store_items where id = p_item_id and active;
  if it.id is null then raise exception 'invalid_item' using errcode = 'P0001'; end if;
  if exists (select 1 from public.user_items where user_id = uid and item_id = it.id) then
    return jsonb_build_object('status', 'owned');
  end if;
  select coalesce(sum(delta), 0) into bal from public.coin_ledger where user_id = uid;
  if bal < it.price then return jsonb_build_object('status', 'insufficient', 'balance', bal); end if;
  insert into public.user_items (user_id, item_id) values (uid, it.id);
  if it.price > 0 then
    insert into public.coin_ledger (user_id, delta, reason, item_id) values (uid, -it.price, 'purchase', it.id);
  end if;
  return jsonb_build_object('status', 'purchased', 'balance', bal - it.price);
end $$;

create or replace function public.equip_item(p_item_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); it public.store_items;
begin
  select si.* into it from public.store_items si join public.user_items ui on ui.item_id = si.id and ui.user_id = uid where si.id = p_item_id;
  if it.id is null then raise exception 'not_owned' using errcode = 'P0001'; end if;
  update public.user_preferences set
    equipped_theme = case when it.category = 'theme' then it.id else equipped_theme end,
    equipped_record = case when it.category = 'record' then it.id else equipped_record end,
    equipped_profile = case when it.category = 'profile' then it.id else equipped_profile end
  where user_id = uid;
  return jsonb_build_object('status', 'equipped', 'category', it.category);
end $$;

-- ---------------------------------------------------------------------------
-- Shared study rooms
-- ---------------------------------------------------------------------------
create or replace function public.create_room(p_title text, p_planned_seconds int, p_invitees uuid[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); t text := btrim(coalesce(p_title, '')); rid uuid; f uuid; n int := 0;
begin
  perform private.rate_limit('room_create', 20, interval '1 day');
  if char_length(t) < 1 or char_length(t) > 40 or t ~ '[[:cntrl:]<>]' then raise exception 'invalid_title' using errcode = 'P0001'; end if;
  if p_planned_seconds is null or not (p_planned_seconds between 300 and 10800 or p_planned_seconds = 10) then
    raise exception 'invalid_duration' using errcode = 'P0001';
  end if;
  if p_invitees is null or cardinality(p_invitees) < 1 or cardinality(p_invitees) > 5 then
    raise exception 'invalid_invitees' using errcode = 'P0001';
  end if;
  update public.study_rooms set status = 'cancelled', ended_at = now() where host_id = uid and status = 'lobby';
  insert into public.study_rooms (host_id, title, planned_seconds) values (uid, t, p_planned_seconds) returning id into rid;
  insert into public.study_room_members (room_id, user_id, state, is_host, responded_at) values (rid, uid, 'joined', true, now());
  for f in select distinct unnest(p_invitees) loop
    if f <> uid and private.are_friends(uid, f) and not private.is_blocked_either(uid, f)
       and exists (select 1 from public.privacy_settings where user_id = f and allow_room_invites) then
      insert into public.study_room_members (room_id, user_id) values (rid, f) on conflict do nothing;
      n := n + 1;
    end if;
  end loop;
  if n = 0 then raise exception 'no_eligible_invitees' using errcode = 'P0001'; end if;
  perform private.notify_room(rid);
  return jsonb_build_object('room_id', rid, 'invited', n);
end $$;

create or replace function public.respond_room_invite(p_room_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); n int;
begin
  perform private.expire_rooms();
  update public.study_room_members m set state = case when p_accept then 'joined'::public.room_member_state else 'declined'::public.room_member_state end,
         responded_at = now()
    from public.study_rooms r
   where r.id = m.room_id and m.room_id = p_room_id and m.user_id = uid and m.state = 'invited' and r.status in ('lobby', 'running');
  get diagnostics n = row_count;
  if n = 0 then raise exception 'invite_not_found' using errcode = 'P0001'; end if;
  perform private.notify_room(p_room_id);
  return jsonb_build_object('status', case when p_accept then 'joined' else 'declined' end);
end $$;

create or replace function public.start_room(p_room_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); r public.study_rooms;
begin
  update public.study_rooms set status = 'running', starts_at = now() + interval '5 seconds',
         ends_at = now() + interval '5 seconds' + make_interval(secs => planned_seconds)
   where id = p_room_id and host_id = uid and status = 'lobby' returning * into r;
  if r.id is null then raise exception 'room_not_startable' using errcode = 'P0001'; end if;
  perform private.notify_room(r.id);
  return jsonb_build_object('status', 'running', 'starts_at', r.starts_at, 'ends_at', r.ends_at, 'server_now', now());
end $$;

create or replace function public.leave_room(p_room_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); r public.study_rooms;
begin
  select * into r from public.study_rooms where id = p_room_id;
  if r.id is null or not private.is_room_member(p_room_id, uid) then raise exception 'room_not_found' using errcode = 'P0001'; end if;
  update public.study_room_members set state = 'left', responded_at = now()
   where room_id = p_room_id and user_id = uid and state in ('invited', 'joined');
  if r.host_id = uid and r.status = 'lobby' then
    update public.study_rooms set status = 'cancelled', ended_at = now() where id = p_room_id;
  elsif r.status = 'running' and not exists (select 1 from public.study_room_members where room_id = p_room_id and state = 'joined') then
    update public.study_rooms set status = 'ended', ended_at = now() where id = p_room_id;
  end if;
  perform private.notify_room(p_room_id);
  return jsonb_build_object('status', 'left');
end $$;

-- Rooms you are part of. Other members are named only if they are you, the host,
-- or your own friends; anyone else is counted but not identified.
create or replace function public.get_my_rooms() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false);
begin
  perform private.expire_rooms();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'title', r.title, 'planned_seconds', r.planned_seconds, 'status', r.status,
      'starts_at', r.starts_at, 'ends_at', r.ends_at, 'created_at', r.created_at,
      'is_host', r.host_id = uid, 'host', private.public_profile(r.host_id),
      'my_state', me.state, 'my_session_id', me.session_id,
      'members', (select coalesce(jsonb_agg(
                    case when m.user_id = uid or m.user_id = r.host_id or private.are_friends(uid, m.user_id)
                      then private.public_profile(m.user_id) || jsonb_build_object('state', m.state, 'is_host', m.is_host, 'is_me', m.user_id = uid)
                      else jsonb_build_object('state', m.state, 'is_host', false, 'is_me', false, 'hidden', true) end
                    order by m.is_host desc, m.invited_at), '[]'::jsonb)
                  from public.study_room_members m where m.room_id = r.id and m.state in ('invited', 'joined', 'completed')),
      'server_now', now()
    ) order by r.created_at desc)
    from public.study_rooms r
    join public.study_room_members me on me.room_id = r.id and me.user_id = uid
    where me.state in ('invited', 'joined', 'completed')
      and (r.status in ('lobby', 'running') or (r.status = 'ended' and r.ended_at > now() - interval '1 hour'))
  ), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------------
-- Data rights
-- ---------------------------------------------------------------------------
create or replace function public.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_user(false);
begin
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', id, 'email', email, 'created_at', created_at, 'last_sign_in_at', last_sign_in_at) from auth.users where id = uid),
    'profile', (select to_jsonb(p) from public.profiles p where id = uid),
    'preferences', (select to_jsonb(p) from public.user_preferences p where user_id = uid),
    'privacy', (select to_jsonb(p) from public.privacy_settings p where user_id = uid),
    'study_sessions', coalesce((select jsonb_agg(to_jsonb(s) order by s.started_at) from public.study_sessions s where user_id = uid), '[]'::jsonb),
    'records', coalesce((select jsonb_agg(to_jsonb(r) order by r.earned_at) from public.vinyl_records r where user_id = uid), '[]'::jsonb),
    'coin_ledger', coalesce((select jsonb_agg(to_jsonb(c) order by c.id) from public.coin_ledger c where user_id = uid), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_jsonb(i)) from public.user_items i where user_id = uid), '[]'::jsonb),
    'friends', coalesce((select jsonb_agg(private.public_profile(case when user_low = uid then user_high else user_low end) || jsonb_build_object('since', created_at))
                 from public.friendships where uid in (user_low, user_high)), '[]'::jsonb),
    'friend_requests', coalesce((select jsonb_agg(jsonb_build_object('direction', case when sender_id = uid then 'sent' else 'received' end,
                 'status', status, 'created_at', created_at, 'responded_at', responded_at)) from public.friend_requests where uid in (sender_id, recipient_id)), '[]'::jsonb),
    'blocked', public.get_blocked_users(),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('created_at', created_at, 'expires_at', expires_at, 'use_count', use_count, 'revoked_at', revoked_at))
                 from public.friend_invites where inviter_id = uid), '[]'::jsonb),
    'reports_filed', coalesce((select jsonb_agg(jsonb_build_object('reason', reason, 'status', status, 'created_at', created_at, 'details', details))
                 from public.reports where reporter_id = uid), '[]'::jsonb),
    'rooms', coalesce((select jsonb_agg(jsonb_build_object('title', r.title, 'planned_seconds', r.planned_seconds, 'status', r.status, 'my_state', m.state, 'created_at', r.created_at))
                 from public.study_room_members m join public.study_rooms r on r.id = m.room_id where m.user_id = uid), '[]'::jsonb)
  );
end $$;

-- Permanently deletes the caller's account. Cascades remove profile, preferences,
-- privacy, sessions, records, ledger, friendships, requests, blocks, invites, rooms
-- they host and presence. Reports they filed or that concern them are kept for
-- safety review with the account link removed.
create or replace function public.delete_my_account() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false);
begin
  perform private.notify_friends(uid, 'friends');
  delete from auth.users where id = uid;
  return jsonb_build_object('deleted', true);
end $$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- Policy helpers must be executable by the querying role.
grant usage on schema private to authenticated;
grant execute on function private.are_friends(uuid, uuid), private.is_room_member(uuid, uuid),
  private.is_room_topic_member(text) to authenticated;

grant execute on function
  public.username_available(text),
  public.save_profile(text, text, text, boolean),
  public.send_friend_request(text),
  public.respond_friend_request(uuid, boolean),
  public.cancel_friend_request(uuid),
  public.remove_friend(uuid),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.report_user(uuid, public.report_reason, text, boolean),
  public.create_invite(),
  public.revoke_invite(uuid),
  public.redeem_invite(text),
  public.get_friends(),
  public.get_friend_requests(),
  public.get_blocked_users(),
  public.get_leaderboard(),
  public.heartbeat(text, text),
  public.go_offline(text),
  public.start_session(uuid, int, uuid),
  public.complete_session(uuid, timestamptz),
  public.end_session(uuid, text),
  public.record_offline_session(uuid, int, timestamptz, timestamptz),
  public.import_local_history(jsonb),
  public.get_my_summary(),
  public.purchase_item(text),
  public.equip_item(text),
  public.create_room(text, int, uuid[]),
  public.respond_room_invite(uuid, boolean),
  public.start_room(uuid),
  public.leave_room(uuid),
  public.get_my_rooms(),
  public.export_my_data(),
  public.delete_my_account()
to authenticated;
