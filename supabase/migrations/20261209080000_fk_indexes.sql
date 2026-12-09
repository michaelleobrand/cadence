-- Cover every foreign key with an index (performance advisor 0001, "unindexed foreign keys").
-- Without these, deleting or re-keying a referenced row scans the whole referencing table,
-- and joins along these keys can't use an index. Nullable keys get partial indexes, which
-- Postgres still uses for the equality lookups a foreign key check makes.
-- Replaces supabase/pending/fk_indexes.sql.

create index if not exists study_room_members_session on public.study_room_members (session_id) where session_id is not null;
create index if not exists coin_ledger_item on public.coin_ledger (item_id) where item_id is not null;
create index if not exists user_items_item on public.user_items (item_id);
create index if not exists reports_reviewed_by on public.reports (reviewed_by) where reviewed_by is not null;
create index if not exists moderation_actions_report on public.moderation_actions (report_id);
create index if not exists moderation_actions_moderator on public.moderation_actions (moderator_id);
create index if not exists user_preferences_equipped_theme on public.user_preferences (equipped_theme) where equipped_theme is not null;
create index if not exists user_preferences_equipped_record on public.user_preferences (equipped_record) where equipped_record is not null;
create index if not exists user_preferences_equipped_profile on public.user_preferences (equipped_profile) where equipped_profile is not null;
