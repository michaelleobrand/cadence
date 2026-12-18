-- Nightly housekeeping with Supabase Cron (pg_cron).
--
-- private.run_cleanups() deletes rows nothing reads any more and returns how many it removed:
--   * rate limit events older than 3 days (the longest rate limit window is 1 day);
--   * per-tab presence heartbeats older than 1 day, keeping each person's newest one so
--     "last seen" still works (friends already see anyone silent for 2 minutes as offline);
--   * invite links that expired, were revoked or were used up more than 30 days ago;
--   * pg_cron's own run history older than 7 days (pg_cron never prunes it by itself).
-- It also ends study rooms whose time ran out and cancels lobbies left open for 6 hours.
-- The room functions already do that whenever anyone opens rooms; this covers quiet nights.
-- It runs every night at 16:30 UTC (03:30 in Melbourne in summer, 02:30 in winter).

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create or replace function private.run_cleanups() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n_rate int; n_tabs int; n_invites int; n_cron int;
begin
  perform private.expire_rooms();

  delete from private.rate_events where created_at < now() - interval '3 days';
  get diagnostics n_rate = row_count;

  delete from private.presence_tabs t
   where t.last_seen_at < now() - interval '1 day'
     and exists (select 1 from private.presence_tabs newer
                  where newer.user_id = t.user_id and newer.last_seen_at > t.last_seen_at);
  get diagnostics n_tabs = row_count;

  delete from public.friend_invites
   where expires_at < now() - interval '30 days'
      or revoked_at < now() - interval '30 days'
      or (use_count >= max_uses and created_at < now() - interval '30 days');
  get diagnostics n_invites = row_count;

  delete from cron.job_run_details where end_time < now() - interval '7 days';
  get diagnostics n_cron = row_count;

  return jsonb_build_object('rate_events', n_rate, 'presence_tabs', n_tabs,
                            'friend_invites', n_invites, 'cron_history', n_cron);
end $$;

revoke all on function private.run_cleanups() from public, anon, authenticated;

-- cron.schedule replaces an existing job with the same name, so re-running this is safe.
select cron.schedule('cadence-nightly-cleanup', '30 16 * * *', $$select private.run_cleanups()$$);
