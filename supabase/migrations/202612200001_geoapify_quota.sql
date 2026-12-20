begin;

create table kouspam_private.geoapify_quota_config (
  singleton boolean primary key default true check (singleton),
  gate_digest bytea not null check (octet_length(gate_digest) = 32),
  daily_credit_limit integer not null default 2400 check (daily_credit_limit between 1 and 2400)
);

create table kouspam_private.geoapify_credit_reservations (
  reserved_at timestamptz not null,
  operation text not null check (operation in ('route_pair', 'geocode_search', 'geocode_reverse')),
  credits integer generated always as (case when operation = 'route_pair' then 2 else 1 end) stored
);
create index geoapify_credit_window on kouspam_private.geoapify_credit_reservations (reserved_at);

alter table kouspam_private.geoapify_quota_config enable row level security;
alter table kouspam_private.geoapify_credit_reservations enable row level security;
revoke all on kouspam_private.geoapify_quota_config,
  kouspam_private.geoapify_credit_reservations from public, anon, authenticated, service_role;

-- One credit per geocoding request. A two-point route reserves its base credit
-- and an extra credit for a possible 500 km block, without refund on failure.
create function public.kouspam_reserve_geoapify(p_token text, p_operation text)
returns table (allowed boolean, retry_after integer)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  cap integer;
  at_time timestamptz;
  cost integer;
  used_day integer;
  used_minute integer;
  used_second integer;
  earliest_minute timestamptz;
  earliest_second timestamptz;
  wait_until timestamptz;
begin
  if p_token is null or length(p_token) <> 64 or p_token !~ '^[a-f0-9]{64}$'
     or p_operation is null or p_operation not in ('route_pair', 'geocode_search', 'geocode_reverse') then
    raise exception 'Invalid quota reservation' using errcode = '42501';
  end if;

  -- Only a valid server credential can take the shared transaction lock.
  select c.daily_credit_limit into cap
  from kouspam_private.geoapify_quota_config c
  where c.singleton and c.gate_digest = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
  for update;
  if not found then
    raise exception 'Invalid quota reservation' using errcode = '42501';
  end if;

  at_time := pg_catalog.clock_timestamp();
  cost := case when p_operation = 'route_pair' then 2 else 1 end;
  delete from kouspam_private.geoapify_credit_reservations where reserved_at <= at_time - interval '24 hours';
  select coalesce(sum(credits), 0)::integer,
         count(*) filter (where reserved_at > at_time - interval '60 seconds')::integer,
         min(reserved_at) filter (where reserved_at > at_time - interval '60 seconds'),
         count(*) filter (where reserved_at > at_time - interval '1 second')::integer,
         min(reserved_at) filter (where reserved_at > at_time - interval '1 second')
    into used_day, used_minute, earliest_minute, used_second, earliest_second
    from kouspam_private.geoapify_credit_reservations;

  wait_until := greatest(
    case when used_minute >= 60 then earliest_minute + interval '60 seconds' end,
    case when used_second >= 4 then earliest_second + interval '1 second' end
  );
  if used_day + cost > cap then
    select greatest(wait_until, min(expiry.reserved_at) + interval '24 hours') into wait_until
    from (
      select reserved_at, sum(credits) over (order by reserved_at) as released
      from kouspam_private.geoapify_credit_reservations
    ) expiry
    where expiry.released >= used_day + cost - cap;
    if wait_until is null then
      return query select false, 86400;
      return;
    end if;
  end if;
  if wait_until is not null then
    return query select false, greatest(1, ceil(extract(epoch from wait_until - at_time))::integer);
    return;
  end if;

  insert into kouspam_private.geoapify_credit_reservations (reserved_at, operation) values (at_time, p_operation);
  return query select true, 0;
end;
$$;

revoke all on function public.kouspam_reserve_geoapify(text, text) from public, anon, authenticated, service_role;
-- Netlify uses a publishable Supabase key and the separate high-entropy gate token.
grant execute on function public.kouspam_reserve_geoapify(text, text) to anon;

commit;
