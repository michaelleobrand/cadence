-- Cadence social backend: relationships, moderation, study data, rewards, presence, rooms.

-- ---------------------------------------------------------------------------
-- Friend requests and friendships
-- ---------------------------------------------------------------------------
create type public.friend_request_status as enum ('pending', 'accepted', 'declined', 'cancelled');

create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  status public.friend_request_status not null default 'pending',
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friend_requests_not_self check (sender_id <> recipient_id)
);
-- At most one pending request between any pair, in either direction.
create unique index friend_requests_one_pending on public.friend_requests
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id)) where status = 'pending';
create index friend_requests_recipient on public.friend_requests (recipient_id, created_at desc) where status = 'pending';
create index friend_requests_sender on public.friend_requests (sender_id, created_at desc) where status = 'pending';

-- One row per pair, stored with the smaller id first, so duplicates are impossible.
create table public.friendships (
  user_low uuid not null references public.profiles (id) on delete cascade,
  user_high uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_low, user_high),
  constraint friendships_ordered check (user_low < user_high)
);
create index friendships_high on public.friendships (user_high);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);

-- Invitation links. Only a SHA-256 hash of the token is stored.
create table public.friend_invites (
  id uuid primary key default gen_random_uuid(),
  inviter_id uuid not null references public.profiles (id) on delete cascade,
  token_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  max_uses smallint not null default 1 check (max_uses between 1 and 10),
  use_count smallint not null default 0 check (use_count >= 0),
  revoked_at timestamptz,
  constraint friend_invites_uses check (use_count <= max_uses)
);
create index friend_invites_inviter on public.friend_invites (inviter_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Reports and moderation
-- ---------------------------------------------------------------------------
create type public.report_reason as enum
  ('harassment', 'inappropriate_name', 'inappropriate_avatar', 'spam', 'impersonation', 'safety_concern', 'other');
create type public.report_status as enum ('open', 'reviewing', 'actioned', 'dismissed');

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_user_id uuid references public.profiles (id) on delete set null,
  -- Snapshot so moderators keep context if the account changes its name.
  reported_username text,
  reported_display_name text,
  reason public.report_reason not null,
  details text check (details is null or char_length(details) <= 1000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  resolution_note text
);
create index reports_status on public.reports (status, created_at);
create index reports_reported on public.reports (reported_user_id);
create index reports_reporter on public.reports (reporter_id, created_at desc);

create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid references public.reports (id) on delete set null,
  moderator_id uuid references auth.users (id) on delete set null,
  target_user_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('note', 'warn', 'rename_required', 'avatar_reset', 'suspend', 'ban', 'dismiss')),
  note text check (note is null or char_length(note) <= 2000),
  created_at timestamptz not null default now()
);
create index moderation_actions_target on public.moderation_actions (target_user_id, created_at desc);

-- Moderators are managed with the service role or SQL only.
create table private.moderators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Shared study rooms (private, invite-only, friends only)
-- ---------------------------------------------------------------------------
create type public.room_status as enum ('lobby', 'running', 'ended', 'cancelled');
create type public.room_member_state as enum ('invited', 'joined', 'declined', 'left', 'completed');

create table public.study_rooms (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 40),
  planned_seconds int not null check (planned_seconds between 300 and 10800 or planned_seconds = 10),
  status public.room_status not null default 'lobby',
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint study_rooms_times check (status in ('lobby', 'cancelled') or (starts_at is not null and ends_at is not null))
);
create index study_rooms_host on public.study_rooms (host_id, created_at desc);

create table public.study_room_members (
  room_id uuid not null references public.study_rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  state public.room_member_state not null default 'invited',
  is_host boolean not null default false,
  invited_at timestamptz not null default now(),
  responded_at timestamptz,
  session_id uuid,
  primary key (room_id, user_id)
);
create index study_room_members_user on public.study_room_members (user_id) where state in ('invited', 'joined');

-- ---------------------------------------------------------------------------
-- Study sessions, records, rewards
-- ---------------------------------------------------------------------------
create type public.session_status as enum ('active', 'completed', 'stopped', 'abandoned');
-- live: started and completed against server time (verified).
-- offline: timed entirely while disconnected, checked for plausibility, not verified.
-- imported: guest history moved into a new account, not verified.
create type public.session_source as enum ('live', 'offline', 'imported');

create table public.study_sessions (
  id uuid primary key,                 -- generated by the client; doubles as the idempotency key
  user_id uuid not null references public.profiles (id) on delete cascade,
  room_id uuid references public.study_rooms (id) on delete set null,
  source public.session_source not null default 'live',
  status public.session_status not null default 'active',
  planned_seconds int not null check (planned_seconds between 5 and 10800),
  -- Anything shorter than 5 minutes is a demo/test session: kept for history,
  -- never counted for coins, streaks, friends' stats or leaderboards.
  is_demo boolean generated always as (planned_seconds < 300) stored,
  started_at timestamptz not null,
  completed_at timestamptz,
  ended_at timestamptz,
  credited_seconds int not null default 0 check (credited_seconds >= 0 and credited_seconds <= planned_seconds),
  verified boolean not null default false,
  client_ref text check (client_ref is null or char_length(client_ref) <= 64),
  created_at timestamptz not null default now(),
  constraint study_sessions_client_ref unique (user_id, client_ref),
  constraint study_sessions_completed_has_time check (status <> 'completed' or completed_at is not null),
  constraint study_sessions_verified_live check (not verified or source = 'live')
);
-- One running session per user, whatever the number of tabs or devices.
create unique index study_sessions_one_active on public.study_sessions (user_id) where status = 'active';
create index study_sessions_user_completed on public.study_sessions (user_id, completed_at desc) where status = 'completed';
create index study_sessions_room on public.study_sessions (room_id) where room_id is not null;
-- Timed sessions can never overlap for the same student.
alter table public.study_sessions add constraint study_sessions_no_overlap
  exclude using gist (user_id with =, tstzrange(started_at, completed_at) with &&)
  where (status = 'completed' and source <> 'imported');

alter table public.study_room_members add constraint study_room_members_session
  foreign key (session_id) references public.study_sessions (id) on delete set null;

create table public.vinyl_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null unique references public.study_sessions (id) on delete cascade,
  title text not null,
  label_color text not null,
  minutes int not null check (minutes between 0 and 180),
  is_demo boolean not null default false,
  earned_at timestamptz not null default now()
);
create index vinyl_records_user on public.vinyl_records (user_id, earned_at desc);

create table public.store_items (
  id text primary key,
  name text not null,
  category text not null check (category in ('theme', 'record', 'profile')),
  price int not null check (price >= 0),
  active boolean not null default true
);
insert into public.store_items (id, name, category, price) values
  ('theme-classic', 'Classic Parchment', 'theme', 0),
  ('record-classic', 'Classic Record', 'record', 0),
  ('theme-tokyo-dusk', 'Tokyo Dusk', 'theme', 300),
  ('theme-forest-study', 'Forest Study', 'theme', 300),
  ('theme-winter-library', 'Winter Library', 'theme', 300),
  ('record-bach', 'Bach Focus Set', 'record', 200),
  ('record-classical', 'Classical Focus', 'record', 200),
  ('record-rainy', 'Rainy Day', 'record', 150),
  ('profile-bookshelf', 'Book Shelf', 'profile', 200),
  ('profile-streak-frame', 'Streak Frame', 'profile', 150),
  ('profile-vinyl-badge', 'Vinyl Badge', 'profile', 150);

alter table public.user_preferences
  add constraint prefs_theme_fk foreign key (equipped_theme) references public.store_items (id),
  add constraint prefs_record_fk foreign key (equipped_record) references public.store_items (id),
  add constraint prefs_profile_fk foreign key (equipped_profile) references public.store_items (id);

create table public.user_items (
  user_id uuid not null references public.profiles (id) on delete cascade,
  item_id text not null references public.store_items (id),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

-- Coin balance is the sum of this append-only ledger. Never stored client-side.
create table public.coin_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  delta int not null check (delta <> 0),
  reason text not null check (reason in ('session_reward', 'purchase', 'adjustment')),
  session_id uuid references public.study_sessions (id) on delete set null,
  item_id text references public.store_items (id),
  created_at timestamptz not null default now()
);
create unique index coin_ledger_once_per_session on public.coin_ledger (session_id) where reason = 'session_reward';
create unique index coin_ledger_once_per_item on public.coin_ledger (user_id, item_id) where reason = 'purchase';
create index coin_ledger_user on public.coin_ledger (user_id);

-- ---------------------------------------------------------------------------
-- Presence
-- ---------------------------------------------------------------------------
-- Per-tab heartbeats. Internal; friends never read this.
create table private.presence_tabs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  tab_id text not null check (char_length(tab_id) <= 64),
  status text not null check (status in ('online', 'studying', 'break')),
  studying_since timestamptz,
  last_seen_at timestamptz not null default now(),
  primary key (user_id, tab_id)
);

-- Friend-visible projection, already filtered by the owner's privacy settings.
-- visible_status null means "hidden": friends cannot read the row at all.
create table public.presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  visible_status text check (visible_status in ('offline', 'online', 'studying', 'break')),
  studying_since timestamptz,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- RLS: enable everywhere, deny by default, grant narrowly.
-- ---------------------------------------------------------------------------
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.blocks enable row level security;
alter table public.friend_invites enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_actions enable row level security;
alter table public.study_rooms enable row level security;
alter table public.study_room_members enable row level security;
alter table public.study_sessions enable row level security;
alter table public.vinyl_records enable row level security;
alter table public.store_items enable row level security;
alter table public.user_items enable row level security;
alter table public.coin_ledger enable row level security;
alter table public.presence enable row level security;

revoke all on public.friend_requests, public.friendships, public.blocks, public.friend_invites,
  public.reports, public.moderation_actions, public.study_rooms, public.study_room_members,
  public.study_sessions, public.vinyl_records, public.store_items, public.user_items,
  public.coin_ledger, public.presence from anon, authenticated;

-- Helpers used by policies. SECURITY DEFINER avoids recursive policy checks.
create or replace function private.are_friends(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.friendships where user_low = least(a, b) and user_high = greatest(a, b));
$$;
create or replace function private.is_blocked_either(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;
create or replace function private.is_room_member(p_room uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.study_room_members
                  where room_id = p_room and user_id = p_user and state in ('invited', 'joined', 'completed'));
$$;

grant select on public.friend_requests to authenticated;
create policy fr_select_party on public.friend_requests for select to authenticated
  using ((select auth.uid()) in (sender_id, recipient_id));

grant select on public.friendships to authenticated;
create policy friendships_select_party on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_low, user_high));

grant select on public.blocks to authenticated;
create policy blocks_select_own on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()));

grant select (id, inviter_id, created_at, expires_at, max_uses, use_count, revoked_at) on public.friend_invites to authenticated;
create policy invites_select_own on public.friend_invites for select to authenticated
  using (inviter_id = (select auth.uid()));

-- Reporters may see the status of their own reports, not moderator notes.
grant select (id, reported_user_id, reported_username, reason, status, created_at) on public.reports to authenticated;
create policy reports_select_own on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()));
-- moderation_actions: no policies. Service role / moderator tooling only.

grant select on public.study_rooms to authenticated;
create policy rooms_select_member on public.study_rooms for select to authenticated
  using (private.is_room_member(id, (select auth.uid())));

grant select on public.study_room_members to authenticated;
create policy room_members_select_member on public.study_room_members for select to authenticated
  using (private.is_room_member(room_id, (select auth.uid())));

grant select on public.study_sessions to authenticated;
create policy sessions_select_own on public.study_sessions for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.vinyl_records to authenticated;
create policy records_select_own on public.vinyl_records for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.store_items to anon, authenticated;
create policy store_items_public on public.store_items for select to anon, authenticated using (active);

grant select on public.user_items to authenticated;
create policy user_items_select_own on public.user_items for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.coin_ledger to authenticated;
create policy ledger_select_own on public.coin_ledger for select to authenticated
  using (user_id = (select auth.uid()));

grant select on public.presence to authenticated;
create policy presence_select on public.presence for select to authenticated
  using (user_id = (select auth.uid())
         or (visible_status is not null and private.are_friends((select auth.uid()), user_id)));
