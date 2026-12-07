-- Cadence social backend: profile, friends, invites, reports, social reads, presence RPCs.

-- ---------------------------------------------------------------------------
-- Profile and onboarding
-- ---------------------------------------------------------------------------
create or replace function public.username_available(p_username text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); v text := lower(btrim(coalesce(p_username, '')));
begin
  perform private.rate_limit('username_lookup', 60, interval '1 hour');
  if v !~ '^[a-z0-9_]{3,20}$' then return jsonb_build_object('available', false, 'reason', 'invalid'); end if;
  if v in ('admin', 'administrator', 'cadence', 'support', 'moderator', 'mod', 'staff', 'help', 'official', 'system', 'root', 'teacher', 'parent', 'null', 'undefined')
     or v like 'cadence%' then
    return jsonb_build_object('available', false, 'reason', 'reserved');
  end if;
  if exists (select 1 from public.profiles where username = v and id <> uid) then
    return jsonb_build_object('available', false, 'reason', 'taken');
  end if;
  return jsonb_build_object('available', true);
end $$;

create or replace function public.save_profile(p_username text, p_display_name text, p_avatar_key text, p_confirm_age boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user(false);
  v text := lower(btrim(coalesce(p_username, '')));
  dn text := btrim(coalesce(p_display_name, ''));
  cur public.profiles; res public.profiles;
begin
  select * into cur from public.profiles where id = uid for update;
  if v !~ '^[a-z0-9_]{3,20}$' then raise exception 'invalid_username' using errcode = 'P0001'; end if;
  if v in ('admin', 'administrator', 'cadence', 'support', 'moderator', 'mod', 'staff', 'help', 'official', 'system', 'root', 'teacher', 'parent', 'null', 'undefined')
     or v like 'cadence%' then
    raise exception 'username_reserved' using errcode = 'P0001';
  end if;
  if char_length(dn) < 1 or char_length(dn) > 30 or dn ~ '[[:cntrl:]<>]' then
    raise exception 'invalid_display_name' using errcode = 'P0001';
  end if;
  if p_avatar_key not in ('avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6') then
    raise exception 'invalid_avatar' using errcode = 'P0001';
  end if;
  if cur.onboarded_at is null and not coalesce(p_confirm_age, false) then
    raise exception 'age_confirmation_required' using errcode = 'P0001';
  end if;
  if cur.username is distinct from v then
    perform private.rate_limit('username_change', 5, interval '1 day');
    if exists (select 1 from public.profiles where username = v and id <> uid) then
      raise exception 'username_taken' using errcode = 'P0001';
    end if;
  end if;
  begin
    update public.profiles set username = v, display_name = dn, avatar_key = p_avatar_key,
      onboarded_at = coalesce(onboarded_at, now()),
      age_confirmed_at = coalesce(age_confirmed_at, case when p_confirm_age then now() end),
      terms_accepted_at = coalesce(terms_accepted_at, case when p_confirm_age then now() end)
    where id = uid returning * into res;
  exception when unique_violation then
    raise exception 'username_taken' using errcode = 'P0001';
  end;
  perform private.notify_friends(uid, 'friends');
  return jsonb_build_object('id', res.id, 'username', res.username, 'display_name', res.display_name,
    'avatar_key', res.avatar_key, 'onboarded_at', res.onboarded_at);
end $$;

-- ---------------------------------------------------------------------------
-- Friend requests, friendships, blocking, reporting, invites
-- ---------------------------------------------------------------------------
create or replace function public.send_friend_request(p_username text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  v text := lower(btrim(coalesce(p_username, '')));
  target uuid; allow boolean; rid uuid; pending_out int;
begin
  perform private.rate_limit('username_lookup', 60, interval '1 hour');
  if v !~ '^[a-z0-9_]{3,20}$' then return jsonb_build_object('status', 'not_found'); end if;
  select p.id, ps.allow_friend_requests into target, allow
    from public.profiles p join public.privacy_settings ps on ps.user_id = p.id where p.username = v;
  if target is null then return jsonb_build_object('status', 'not_found'); end if;
  if target = uid then return jsonb_build_object('status', 'self'); end if;
  -- Blocked (either way) looks the same as "not found", so blocks are never revealed.
  if private.is_blocked_either(uid, target) then return jsonb_build_object('status', 'not_found'); end if;
  if private.are_friends(uid, target) then return jsonb_build_object('status', 'already_friends'); end if;
  select id into rid from public.friend_requests where sender_id = target and recipient_id = uid and status = 'pending';
  if rid is not null then
    perform private.make_friends(uid, target);
    return jsonb_build_object('status', 'accepted');
  end if;
  if exists (select 1 from public.friend_requests where sender_id = uid and recipient_id = target and status = 'pending') then
    return jsonb_build_object('status', 'already_pending');
  end if;
  if not allow then return jsonb_build_object('status', 'not_found'); end if;
  perform private.rate_limit('friend_request', 20, interval '1 day');
  select count(*) into pending_out from public.friend_requests where sender_id = uid and status = 'pending';
  if pending_out >= 30 then raise exception 'too_many_pending' using errcode = 'P0001'; end if;
  insert into public.friend_requests (sender_id, recipient_id) values (uid, target);
  perform private.notify(target, 'requests');
  return jsonb_build_object('status', 'sent');
end $$;

create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); r public.friend_requests;
begin
  select * into r from public.friend_requests where id = p_request_id and recipient_id = uid and status = 'pending' for update;
  if r.id is null then raise exception 'request_not_found' using errcode = 'P0001'; end if;
  if p_accept and not private.is_blocked_either(uid, r.sender_id) then
    perform private.make_friends(uid, r.sender_id);
    return jsonb_build_object('status', 'accepted');
  end if;
  update public.friend_requests set status = 'declined', responded_at = now() where id = r.id;
  perform private.notify(r.sender_id, 'requests');
  return jsonb_build_object('status', 'declined');
end $$;

create or replace function public.cancel_friend_request(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); r public.friend_requests;
begin
  update public.friend_requests set status = 'cancelled', responded_at = now()
   where id = p_request_id and sender_id = uid and status = 'pending' returning * into r;
  if r.id is null then raise exception 'request_not_found' using errcode = 'P0001'; end if;
  perform private.notify(r.recipient_id, 'requests');
  return jsonb_build_object('status', 'cancelled');
end $$;

create or replace function public.remove_friend(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); n int;
begin
  delete from public.friendships where user_low = least(uid, p_user_id) and user_high = greatest(uid, p_user_id);
  get diagnostics n = row_count;
  if n > 0 then perform private.notify(p_user_id, 'friends'); end if;
  return jsonb_build_object('removed', n > 0);
end $$;

create or replace function public.block_user(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false);
begin
  if p_user_id is null or p_user_id = uid then raise exception 'invalid_user' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then raise exception 'invalid_user' using errcode = 'P0001'; end if;
  insert into public.blocks (blocker_id, blocked_id) values (uid, p_user_id) on conflict do nothing;
  delete from public.friendships where user_low = least(uid, p_user_id) and user_high = greatest(uid, p_user_id);
  update public.friend_requests set status = case when sender_id = uid then 'cancelled'::public.friend_request_status else 'declined'::public.friend_request_status end,
         responded_at = now()
   where status = 'pending' and ((sender_id = uid and recipient_id = p_user_id) or (sender_id = p_user_id and recipient_id = uid));
  -- Leave shared rooms hosted by either party.
  update public.study_room_members m set state = 'left', responded_at = now()
    from public.study_rooms r
   where r.id = m.room_id and r.status in ('lobby', 'running') and m.state in ('invited', 'joined')
     and ((r.host_id = uid and m.user_id = p_user_id) or (r.host_id = p_user_id and m.user_id = uid));
  perform private.notify(p_user_id, 'friends');
  perform private.notify(uid, 'friends');
  return jsonb_build_object('blocked', true);
end $$;

create or replace function public.unblock_user(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); n int;
begin
  delete from public.blocks where blocker_id = uid and blocked_id = p_user_id;
  get diagnostics n = row_count;
  return jsonb_build_object('unblocked', n > 0);
end $$;

create or replace function public.report_user(p_user_id uuid, p_reason public.report_reason, p_details text default null, p_also_block boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); rid uuid; p public.profiles;
begin
  perform private.rate_limit('report', 10, interval '1 day');
  if p_user_id is null or p_user_id = uid then raise exception 'invalid_user' using errcode = 'P0001'; end if;
  -- Only people you have actually encountered can be reported (no reporting by guessing ids).
  if not (private.are_friends(uid, p_user_id)
          or exists (select 1 from public.friend_requests where (sender_id = uid and recipient_id = p_user_id) or (sender_id = p_user_id and recipient_id = uid))
          or exists (select 1 from public.blocks where blocker_id = uid and blocked_id = p_user_id)
          or exists (select 1 from public.study_room_members a join public.study_room_members b on a.room_id = b.room_id
                      where a.user_id = uid and b.user_id = p_user_id)) then
    raise exception 'invalid_user' using errcode = 'P0001';
  end if;
  select * into p from public.profiles where id = p_user_id;
  insert into public.reports (reporter_id, reported_user_id, reported_username, reported_display_name, reason, details)
  values (uid, p_user_id, p.username, p.display_name, p_reason, nullif(left(btrim(coalesce(p_details, '')), 1000), ''))
  returning id into rid;
  if p_also_block then perform public.block_user(p_user_id); end if;
  return jsonb_build_object('report_id', rid, 'blocked', p_also_block);
end $$;

create or replace function public.create_invite() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); tok text; inv public.friend_invites; active_n int;
begin
  perform private.rate_limit('invite_create', 10, interval '1 day');
  select count(*) into active_n from public.friend_invites
   where inviter_id = uid and revoked_at is null and expires_at > now() and use_count < max_uses;
  if active_n >= 10 then raise exception 'too_many_invites' using errcode = 'P0001'; end if;
  tok := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  insert into public.friend_invites (inviter_id, token_hash, expires_at)
    values (uid, extensions.digest(tok, 'sha256'), now() + interval '7 days') returning * into inv;
  return jsonb_build_object('id', inv.id, 'token', tok, 'expires_at', inv.expires_at);
end $$;

create or replace function public.revoke_invite(p_invite_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); n int;
begin
  update public.friend_invites set revoked_at = now() where id = p_invite_id and inviter_id = uid and revoked_at is null;
  get diagnostics n = row_count;
  return jsonb_build_object('revoked', n > 0);
end $$;

create or replace function public.redeem_invite(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(); inv public.friend_invites;
begin
  perform private.rate_limit('invite_redeem', 20, interval '1 hour');
  if p_token is null or char_length(p_token) <> 32 then return jsonb_build_object('status', 'invalid'); end if;
  select * into inv from public.friend_invites where token_hash = extensions.digest(p_token, 'sha256') for update;
  if inv.id is null or inv.revoked_at is not null or inv.expires_at <= now() or inv.use_count >= inv.max_uses then
    return jsonb_build_object('status', 'invalid');
  end if;
  if inv.inviter_id = uid then return jsonb_build_object('status', 'own_invite'); end if;
  if private.is_blocked_either(uid, inv.inviter_id) then return jsonb_build_object('status', 'invalid'); end if;
  if private.are_friends(uid, inv.inviter_id) then
    return jsonb_build_object('status', 'already_friends', 'friend', private.public_profile(inv.inviter_id));
  end if;
  perform private.make_friends(uid, inv.inviter_id);
  update public.friend_invites set use_count = use_count + 1 where id = inv.id;
  return jsonb_build_object('status', 'friends', 'friend', private.public_profile(inv.inviter_id));
end $$;

-- ---------------------------------------------------------------------------
-- Social reads (privacy-filtered)
-- ---------------------------------------------------------------------------
create or replace function public.get_friends() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); week_from timestamptz := private.week_start_at(uid);
begin
  return coalesce((
    select jsonb_agg(row_to_json(f)::jsonb order by f.sort_key, f.display_name)
    from (
      select p.id as user_id, p.username, coalesce(p.display_name, p.username) as display_name, p.avatar_key,
        fs.created_at as friends_since,
        st.status,
        case when st.status = 'studying' then pr.studying_since end as studying_since,
        case when ps.share_online then pr.last_seen_at end as last_seen_at,
        case when ps.share_weekly_minutes then private.minutes_since(p.id, week_from, true) end as weekly_minutes,
        case when ps.share_streak then private.streak(p.id, false) end as streak,
        case when ps.share_records then (
          select coalesce(jsonb_agg(jsonb_build_object('title', r.title, 'minutes', r.minutes, 'earned_at', r.earned_at) order by r.earned_at desc), '[]'::jsonb)
            from (select r.* from public.vinyl_records r join public.study_sessions s on s.id = r.session_id
                   where r.user_id = p.id and not r.is_demo and s.source <> 'imported'
                   order by r.earned_at desc limit 3) r
        ) end as recent_records,
        case st.status when 'studying' then 0 when 'online' then 1 when 'break' then 2 else 3 end as sort_key
      from public.friendships fs
      join public.profiles p on p.id = case when fs.user_low = uid then fs.user_high else fs.user_low end
      join public.privacy_settings ps on ps.user_id = p.id
      left join public.presence pr on pr.user_id = p.id
      cross join lateral (select case
          when not ps.share_online or pr.visible_status is null then null
          when pr.last_seen_at is null or pr.last_seen_at < now() - interval '120 seconds' then 'offline'
          else pr.visible_status end as status) st
      where uid in (fs.user_low, fs.user_high)
    ) f), '[]'::jsonb);
end $$;

create or replace function public.get_friend_requests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_user(false);
begin
  return jsonb_build_object(
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at) || private.public_profile(r.sender_id) order by r.created_at desc)
                  from public.friend_requests r where r.recipient_id = uid and r.status = 'pending'), '[]'::jsonb),
    -- Outgoing shows only the username you typed: the other person has not agreed to share more.
    'outgoing', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'created_at', r.created_at, 'username', p.username) order by r.created_at desc)
                  from public.friend_requests r join public.profiles p on p.id = r.recipient_id
                 where r.sender_id = uid and r.status = 'pending'), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'created_at', i.created_at, 'expires_at', i.expires_at) order by i.created_at desc)
                  from public.friend_invites i where i.inviter_id = uid and i.revoked_at is null and i.expires_at > now() and i.use_count < i.max_uses), '[]'::jsonb)
  );
end $$;

create or replace function public.get_blocked_users() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_user(false);
begin
  return coalesce((select jsonb_agg(private.public_profile(b.blocked_id) || jsonb_build_object('blocked_at', b.created_at) order by b.created_at desc)
                    from public.blocks b where b.blocker_id = uid), '[]'::jsonb);
end $$;

-- Friends-only weekly leaderboard: verified (server-timed) minutes this week.
-- Friends appear only if they opted in; you always see your own row.
create or replace function public.get_leaderboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); week_from timestamptz := private.week_start_at(uid);
begin
  return jsonb_build_object('week_start', week_from, 'entries', coalesce((
    select jsonb_agg(e order by (e->>'minutes')::int desc, e->>'display_name')
    from (
      select private.public_profile(x.id) || jsonb_build_object('minutes', private.minutes_since(x.id, week_from, true), 'is_me', x.id = uid,
               'opted_in', x.opted_in) as e
      from (
        select uid as id, (select show_on_leaderboard from public.privacy_settings where user_id = uid) as opted_in
        union
        select p.id, true from public.friendships fs
          join public.profiles p on p.id = case when fs.user_low = uid then fs.user_high else fs.user_low end
          join public.privacy_settings ps on ps.user_id = p.id and ps.show_on_leaderboard
         where uid in (fs.user_low, fs.user_high)
      ) x
    ) q), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------------
-- Presence
-- ---------------------------------------------------------------------------
create or replace function public.heartbeat(p_tab_id text, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false); since timestamptz; prev private.presence_tabs;
begin
  if p_tab_id is null or char_length(p_tab_id) not between 8 and 64 then raise exception 'invalid_tab' using errcode = 'P0001'; end if;
  if p_status not in ('online', 'studying', 'break') then raise exception 'invalid_status' using errcode = 'P0001'; end if;
  select * into prev from private.presence_tabs where user_id = uid and tab_id = p_tab_id;
  if prev.user_id is not null and prev.status = p_status and prev.last_seen_at > now() - interval '5 seconds' then
    return jsonb_build_object('server_now', now());   -- throttle
  end if;
  if p_status = 'studying' then
    since := coalesce((select started_at from public.study_sessions where user_id = uid and status = 'active'),
                      case when prev.status = 'studying' then prev.studying_since end, now());
  end if;
  insert into private.presence_tabs (user_id, tab_id, status, studying_since, last_seen_at)
    values (uid, p_tab_id, p_status, since, now())
  on conflict (user_id, tab_id) do update set status = excluded.status, studying_since = excluded.studying_since, last_seen_at = now();
  delete from private.presence_tabs where user_id = uid and last_seen_at < now() - interval '10 minutes';
  perform private.refresh_presence(uid);
  return jsonb_build_object('server_now', now());
end $$;

create or replace function public.go_offline(p_tab_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := private.require_user(false);
begin
  delete from private.presence_tabs where user_id = uid and tab_id = p_tab_id;
  perform private.refresh_presence(uid);
  return jsonb_build_object('server_now', now());
end $$;
