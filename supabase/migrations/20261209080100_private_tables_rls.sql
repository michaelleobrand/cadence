-- Defence in depth for the internal tables in the private schema.
--
-- The private schema is not exposed through the Data API and anon/authenticated have no
-- usage on it, so clients can't reach these tables today. Turning RLS on (with no policies)
-- means that even if the schema were exposed or a grant slipped in later, these roles would
-- still see no rows. The security definer functions that use these tables run as the table
-- owner, which RLS does not apply to, so nothing in the app changes.

alter table private.moderators enable row level security;
alter table private.presence_tabs enable row level security;
alter table private.rate_events enable row level security;

revoke all on private.moderators, private.presence_tabs, private.rate_events from public, anon, authenticated;

comment on table public.moderation_actions is
  'Moderator-only audit trail. RLS is on with no policies on purpose: clients can never read or write it directly.';
