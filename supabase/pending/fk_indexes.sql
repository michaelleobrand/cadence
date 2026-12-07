-- Performance advisor follow-up (INFO level): cover foreign keys used in cascades and joins.
-- Not yet applied. Bundle into the next batch the project owner runs.
create index if not exists study_room_members_session on public.study_room_members (session_id) where session_id is not null;
create index if not exists coin_ledger_item on public.coin_ledger (item_id) where item_id is not null;
create index if not exists user_items_item on public.user_items (item_id);
create index if not exists reports_reviewed_by on public.reports (reviewed_by) where reviewed_by is not null;
create index if not exists moderation_actions_report on public.moderation_actions (report_id);
create index if not exists moderation_actions_moderator on public.moderation_actions (moderator_id);
