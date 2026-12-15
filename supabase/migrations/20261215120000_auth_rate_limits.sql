-- Faster sign-in: the try counter for sign-in and sign-up moves from Netlify Blobs (about 0.5-0.9 s
-- per check, two checks per sign-in) into the database (one short trip for both checks).
--
-- Safe to run before or after the code is deployed: it only adds one table and one function, and the
-- code falls back to the old counter while the function is missing. Safe to run twice.
-- Only the service role (the app's server) can use either.
--
-- Rollback: drop function public.check_auth_rate_limits(text[], integer[], integer);
--           drop table public.auth_rate_limits;

create table if not exists public.auth_rate_limits (
  key text primary key check (char_length(key) <= 200),
  count integer not null,
  reset_at timestamptz not null
);
create index if not exists auth_rate_limits_reset_at_idx on public.auth_rate_limits (reset_at);

alter table public.auth_rate_limits enable row level security;
revoke all on public.auth_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.auth_rate_limits to service_role;

-- Counts one try against each key, in order, and stops at the first key that is already full: a
-- blocked connection must not use up other people's numbers. True = every key had room.
-- Each step is one atomic statement, so simultaneous tries cannot slip past a limit.
create or replace function public.check_auth_rate_limits(p_keys text[], p_limits integer[], p_window_sec integer)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(cardinality(p_keys), 0) = 0 or cardinality(p_keys) is distinct from cardinality(p_limits)
     or array_position(p_keys, null) is not null or array_position(p_limits, null) is not null
     or p_window_sec is null or p_window_sec <= 0 then
    raise exception 'check_auth_rate_limits: bad arguments' using errcode = '22023';
  end if;

  -- Old rows hold phone numbers and addresses, so they do not stay. Rows in use are skipped.
  if random() < 0.02 then
    delete from public.auth_rate_limits where key in (
      select key from public.auth_rate_limits where reset_at < now() - interval '1 hour' limit 500 for update skip locked);
  end if;

  for i in 1 .. cardinality(p_keys) loop
    insert into public.auth_rate_limits as r (key, count, reset_at)
    values (p_keys[i], 1, now() + make_interval(secs => p_window_sec))
    on conflict (key) do update
      set count = case when r.reset_at <= now() then 1 else r.count + 1 end,
          reset_at = case when r.reset_at <= now() then excluded.reset_at else r.reset_at end
      where r.reset_at <= now() or r.count < p_limits[i];
    if not found then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

revoke all on function public.check_auth_rate_limits(text[], integer[], integer) from public, anon, authenticated;
grant execute on function public.check_auth_rate_limits(text[], integer[], integer) to service_role;

notify pgrst, 'reload schema';
