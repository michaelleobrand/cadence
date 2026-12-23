-- Limits on live tutor replies, kept in the database so that they hold across every copy
-- of the server function. Nothing a student writes is stored: only that a reply was asked
-- for, and when. Rows are cleared after three days, like every other rate limit.

-- Counts one tutor reply (or one report of a bad reply) for the signed-in student.
-- True when it may go ahead. Raises 'rate_limited' when they are over the limit.
create or replace function public.tutor_take(p_kind text default 'reply') returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user(false);
  if p_kind = 'reply' then
    perform private.rate_limit('tutor_minute', 12, interval '1 minute');
    perform private.rate_limit('tutor_day', 80, interval '1 day');
  elsif p_kind = 'report' then
    perform private.rate_limit('tutor_report', 30, interval '1 day');
  else
    raise exception 'unknown_kind' using errcode = 'P0001';
  end if;
  return true;
end $$;

revoke all on function public.tutor_take(text) from public, anon;
grant execute on function public.tutor_take(text) to authenticated;
