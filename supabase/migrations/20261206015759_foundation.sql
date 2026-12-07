-- Cadence social backend: foundation.
-- Profiles, preferences, privacy settings, internal helpers and rate limiting.
-- Every table in public has RLS enabled. Writes that need validation go through
-- SECURITY DEFINER functions in later migrations; clients never get blanket write access.

create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Internal schema. Not exposed through the Data API.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Keep new objects in public from being callable or readable by default.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

create or replace function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Profiles. Email lives only in auth.users and is never copied here.
-- No birth date, school, location or real-name fields are collected.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Stored in canonical lower case, so uniqueness is case-insensitive.
  username text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 30),
  avatar_key text not null default 'avatar-1'
    check (avatar_key in ('avatar-1', 'avatar-2', 'avatar-3', 'avatar-4', 'avatar-5', 'avatar-6')),
  -- Extension point for future parent/guardian accounts. Only 'student' exists today.
  account_type text not null default 'student' check (account_type in ('student')),
  age_confirmed_at timestamptz,
  terms_accepted_at timestamptz,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Public-safe identity for a Cadence user. No email, birth date, school or location.';
create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();

create table public.user_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  time_zone text not null default 'Australia/Melbourne' check (time_zone in (
    'Australia/Melbourne', 'Australia/Sydney', 'Australia/Brisbane', 'Australia/Adelaide',
    'Australia/Perth', 'Australia/Hobart', 'Australia/Darwin', 'Pacific/Auckland')),
  week_start text not null default 'monday' check (week_start in ('monday', 'sunday')),
  focus_minutes smallint not null default 45 check (focus_minutes between 5 and 180),
  short_break_minutes smallint not null default 5 check (short_break_minutes between 1 and 60),
  long_break_minutes smallint not null default 30 check (long_break_minutes between 1 and 90),
  long_break_every smallint not null default 4 check (long_break_every between 2 and 8),
  weekly_goal smallint not null default 5 check (weekly_goal between 1 and 50),
  -- Cosmetic interface options (sound, motion, texture, sidebar...). Small and bounded.
  ui jsonb not null default '{}'::jsonb check (jsonb_typeof(ui) = 'object' and pg_column_size(ui) < 4096),
  -- Equipped cosmetics. Changed only through equip_item(), which checks ownership.
  equipped_theme text,
  equipped_record text,
  equipped_profile text,
  updated_at timestamptz not null default now()
);
create trigger user_preferences_touch before update on public.user_preferences for each row execute function private.touch_updated_at();

-- Privacy is off by default for everything that friends could see.
create table public.privacy_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  share_online boolean not null default false,
  share_studying boolean not null default false,
  share_weekly_minutes boolean not null default false,
  share_streak boolean not null default false,
  share_records boolean not null default false,
  show_on_leaderboard boolean not null default false,
  allow_friend_requests boolean not null default true,
  allow_room_invites boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger privacy_settings_touch before update on public.privacy_settings for each row execute function private.touch_updated_at();

-- Rows are created for every new auth user. Nothing from the identity provider
-- (Google name, picture) is copied, to keep data minimal.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.user_preferences (user_id, equipped_theme, equipped_record)
    values (new.id, 'theme-classic', 'record-classic') on conflict do nothing;
  insert into public.privacy_settings (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Rate limiting (internal only).
-- ---------------------------------------------------------------------------
create table private.rate_events (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  action text not null,
  created_at timestamptz not null default now()
);
create index rate_events_lookup on private.rate_events (user_id, action, created_at desc);

-- Raises 'rate_limited' when the caller has used p_max actions in the window.
create or replace function private.rate_limit(p_action text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  select count(*) into n from private.rate_events
   where user_id = auth.uid() and action = p_action and created_at > now() - p_window;
  if n >= p_max then
    raise exception 'rate_limited' using errcode = 'P0001', hint = p_action;
  end if;
  insert into private.rate_events (user_id, action) values (auth.uid(), p_action);
  if random() < 0.02 then
    delete from private.rate_events where created_at < now() - interval '3 days';
  end if;
end $$;

-- Caller must be signed in and have finished onboarding (has a username).
create or replace function private.require_user(p_onboarded boolean default true) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if p_onboarded and not exists (select 1 from public.profiles where id = uid and username is not null) then
    raise exception 'not_onboarded' using errcode = 'P0001';
  end if;
  return uid;
end $$;

-- ---------------------------------------------------------------------------
-- RLS for this migration's tables.
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.privacy_settings enable row level security;

revoke all on public.profiles, public.user_preferences, public.privacy_settings from anon, authenticated;

-- Own profile only. Friends' public fields are read through get_friends(),
-- which applies privacy settings; there is no searchable directory.
grant select on public.profiles to authenticated;
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));

grant select on public.user_preferences to authenticated;
grant update (time_zone, week_start, focus_minutes, short_break_minutes, long_break_minutes, long_break_every, weekly_goal, ui)
  on public.user_preferences to authenticated;
create policy prefs_select_own on public.user_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy prefs_update_own on public.user_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.privacy_settings to authenticated;
grant update (share_online, share_studying, share_weekly_minutes, share_streak, share_records,
  show_on_leaderboard, allow_friend_requests, allow_room_invites) on public.privacy_settings to authenticated;
create policy privacy_select_own on public.privacy_settings for select to authenticated
  using (user_id = (select auth.uid()));
create policy privacy_update_own on public.privacy_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
