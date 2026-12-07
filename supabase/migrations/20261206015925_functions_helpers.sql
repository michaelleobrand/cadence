-- Cadence social backend: internal helpers and the client-facing RPC surface.
-- Every public function is SECURITY DEFINER with an empty search_path, derives the
-- caller from auth.uid(), validates input, and is executable by `authenticated` only.

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

-- Grant classic cosmetics on sign-up (store_items now exists).
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.user_preferences (user_id, equipped_theme, equipped_record)
    values (new.id, 'theme-classic', 'record-classic') on conflict do nothing;
  insert into public.privacy_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.user_items (user_id, item_id)
    values (new.id, 'theme-classic'), (new.id, 'record-classic') on conflict do nothing;
  return new;
end $$;

-- Content-free "something changed" nudge on the user's private Realtime channel.
-- Clients refetch through the privacy-aware functions below. Never fails the caller.
create or replace function private.notify(p_user uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('kind', p_kind), 'nudge', 'user:' || p_user::text, true);
exception when others then
  null;
end $$;

create or replace function private.notify_friends(p_user uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare f uuid;
begin
  for f in select case when user_low = p_user then user_high else user_low end
             from public.friendships where p_user in (user_low, user_high) loop
    perform private.notify(f, p_kind);
  end loop;
end $$;

create or replace function private.notify_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m uuid;
begin
  for m in select user_id from public.study_room_members where room_id = p_room loop
    perform private.notify(m, 'rooms');
  end loop;
  begin
    perform realtime.send(jsonb_build_object('kind', 'room'), 'nudge', 'room:' || p_room::text, true);
  exception when others then null;
  end;
end $$;

create or replace function private.user_tz(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select time_zone from public.user_preferences where user_id = p_user), 'Australia/Melbourne');
$$;

-- Start of the current week for p_user, honouring their time zone and week start.
create or replace function private.week_start_at(p_user uuid) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare tz text; ws text; local_now timestamp;
begin
  select coalesce(time_zone, 'Australia/Melbourne'), coalesce(week_start, 'monday') into tz, ws
    from public.user_preferences where user_id = p_user;
  tz := coalesce(tz, 'Australia/Melbourne'); ws := coalesce(ws, 'monday');
  local_now := now() at time zone tz;
  if ws = 'sunday' then
    return (date_trunc('week', local_now + interval '1 day') - interval '1 day') at time zone tz;
  end if;
  return date_trunc('week', local_now) at time zone tz;
end $$;

-- Minutes of completed, non-demo study since p_since. verified_only = live sessions only.
create or replace function private.minutes_since(p_user uuid, p_since timestamptz, p_verified_only boolean) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(credited_seconds), 0)::int / 60 from public.study_sessions
   where user_id = p_user and status = 'completed' and not is_demo and completed_at >= p_since
     and (not p_verified_only or verified);
$$;

-- Consecutive local days with study, ending today or yesterday.
-- p_include_imported=false gives the version friends may see.
create or replace function private.streak(p_user uuid, p_include_imported boolean) returns int
language plpgsql stable security definer set search_path = '' as $$
declare tz text := private.user_tz(p_user); today date; d date; expected date; n int := 0;
begin
  today := (now() at time zone tz)::date;
  for d in select distinct (completed_at at time zone tz)::date as day from public.study_sessions
            where user_id = p_user and status = 'completed' and not is_demo
              and (p_include_imported or source <> 'imported')
            order by day desc loop
    if expected is null then
      if d < today - 1 then return 0; end if;
      expected := d;
    end if;
    exit when d <> expected;
    n := n + 1;
    expected := d - 1;
  end loop;
  return n;
end $$;

-- Recompute the friend-visible presence row from fresh tab heartbeats and privacy.
create or replace function private.refresh_presence(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  agg_status text; agg_since timestamptz; agg_seen timestamptz;
  ps public.privacy_settings; old public.presence;
  vis text; vis_since timestamptz;
begin
  select
    case when bool_or(status = 'studying') then 'studying'
         when bool_or(status = 'break') then 'break'
         when count(*) > 0 then 'online' end,
    min(studying_since) filter (where status = 'studying'),
    max(last_seen_at)
  into agg_status, agg_since, agg_seen
  from private.presence_tabs where user_id = p_user and last_seen_at > now() - interval '90 seconds';

  if agg_status is null then
    agg_status := 'offline';
    select max(last_seen_at) into agg_seen from private.presence_tabs where user_id = p_user;
  end if;

  select * into ps from public.privacy_settings where user_id = p_user;
  if ps.share_online then
    vis := agg_status;
    if vis in ('studying', 'break') and not ps.share_studying then vis := 'online'; end if;
    vis_since := case when vis = 'studying' then agg_since end;
  end if;

  select * into old from public.presence where user_id = p_user;
  insert into public.presence (user_id, visible_status, studying_since, last_seen_at, updated_at)
    values (p_user, vis, vis_since, case when ps.share_online then agg_seen end, now())
  on conflict (user_id) do update set visible_status = excluded.visible_status,
    studying_since = excluded.studying_since, last_seen_at = excluded.last_seen_at, updated_at = now();

  if old.user_id is null or old.visible_status is distinct from vis or old.studying_since is distinct from vis_since then
    perform private.notify_friends(p_user, 'presence');
  end if;
end $$;

create or replace function private.on_privacy_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_presence(new.user_id);
  perform private.notify_friends(new.user_id, 'friends');
  return new;
end $$;
create trigger privacy_settings_refresh after update on public.privacy_settings
  for each row execute function private.on_privacy_change();

create or replace function private.public_profile(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('user_id', id, 'username', username, 'display_name', coalesce(display_name, username), 'avatar_key', avatar_key)
    from public.profiles where id = p_user;
$$;

create or replace function private.make_friends(a uuid, b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.friendships (user_low, user_high) values (least(a, b), greatest(a, b)) on conflict do nothing;
  update public.friend_requests set status = 'accepted', responded_at = now()
   where status = 'pending' and ((sender_id = a and recipient_id = b) or (sender_id = b and recipient_id = a));
  perform private.notify(a, 'friends');
  perform private.notify(b, 'friends');
end $$;

create or replace function private.session_json(s public.study_sessions) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'status', s.status, 'source', s.source, 'planned_seconds', s.planned_seconds,
    'is_demo', s.is_demo, 'started_at', s.started_at, 'completed_at', s.completed_at, 'verified', s.verified,
    'room_id', s.room_id, 'credited_seconds', s.credited_seconds);
$$;

create or replace function private.record_json(r public.vinyl_records) returns jsonb
language sql stable set search_path = '' as $$
  select case when r.id is null then null else jsonb_build_object('id', r.id, 'session_id', r.session_id, 'title', r.title,
    'label_color', r.label_color, 'minutes', r.minutes, 'is_demo', r.is_demo, 'earned_at', r.earned_at) end;
$$;

create or replace function private.award_record(p_session public.study_sessions) returns public.vinyl_records
language plpgsql security definer set search_path = '' as $$
declare
  titles text[] := array['Practice Sets', 'Chain Rule', 'Mixed Questions', 'Review', 'Derivatives', 'Antiderivatives', 'Probability', 'Functions'];
  colors text[] := array['#e9c98f', '#d9a46f', '#c98c6c', '#b9b07f', '#e3b98a'];
  n int; r public.vinyl_records;
begin
  select count(*) into n from public.vinyl_records where user_id = p_session.user_id;
  insert into public.vinyl_records (user_id, session_id, title, label_color, minutes, is_demo, earned_at)
  values (p_session.user_id, p_session.id,
          'Side ' || case when n % 2 = 1 then 'B' else 'A' end || ' · ' || titles[1 + n % array_length(titles, 1)],
          colors[1 + n % array_length(colors, 1)],
          greatest(case when p_session.is_demo then 0 else 1 end, round(p_session.credited_seconds / 60.0)::int),
          p_session.is_demo, coalesce(p_session.completed_at, now()))
  on conflict (session_id) do nothing
  returning * into r;
  if r.id is null then select * into r from public.vinyl_records where session_id = p_session.id; end if;
  return r;
end $$;

create or replace function private.is_room_topic_member(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare rid uuid;
begin
  if p_topic !~ '^room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  rid := substring(p_topic from 6)::uuid;
  return exists (select 1 from public.study_room_members m join public.study_rooms r on r.id = m.room_id
                  where m.room_id = rid and m.user_id = auth.uid() and m.state in ('invited', 'joined', 'completed')
                    and r.status in ('lobby', 'running'));
end $$;

-- Close rooms whose time has passed. Called lazily from room reads.
create or replace function private.expire_rooms() returns void
language sql security definer set search_path = '' as $$
  update public.study_rooms set status = 'ended', ended_at = now()
   where status = 'running' and ends_at < now() - interval '2 minutes';
  update public.study_rooms set status = 'cancelled', ended_at = now()
   where status = 'lobby' and created_at < now() - interval '6 hours';
$$;
