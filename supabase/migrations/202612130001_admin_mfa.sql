begin;

-- Only factors approved during operator provisioning may unlock the admin RPC.
create table kouspam_private.kouspam_admin_factors (
  user_id uuid not null references auth.users(id) on delete cascade,
  factor_id uuid not null references auth.mfa_factors(id) on delete cascade,
  primary key (user_id, factor_id)
);
alter table kouspam_private.kouspam_admin_factors enable row level security;
revoke all on kouspam_private.kouspam_admin_factors from public, anon, authenticated, service_role;

create function kouspam_private.kouspam_admin_mfa(actor uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select actor is not null and coalesce(auth.jwt()->>'aal' = 'aal2', false) and exists (
    select 1 from auth.sessions s
    join auth.mfa_factors f on f.id = s.factor_id and f.user_id = s.user_id
    join kouspam_private.kouspam_admin_factors g
      on g.user_id = s.user_id and g.factor_id = f.id
    where s.user_id = actor and s.id::text = auth.jwt()->>'session_id'
      and s.aal = 'aal2' and f.status = 'verified' and f.factor_type = 'totp'
  );
$$;
revoke all on function kouspam_private.kouspam_admin_mfa(uuid) from public, anon, authenticated, service_role;

create function public.kouspam_admin_ready() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select kouspam_private.kouspam_admin_mfa(p.user_id)
    from public.kouspam_profiles p
    where p.user_id = (select kouspam_private.kouspam_session_user()) and p.role = 'admin'
  ), false);
$$;
revoke all on function public.kouspam_admin_ready() from public, anon, authenticated, service_role;
grant execute on function public.kouspam_admin_ready() to authenticated;

create or replace function public.kouspam_admin_users(p_before timestamptz default null, p_before_id uuid default null)
returns table (user_id uuid, display_name text, role public.kouspam_role, driver_requested boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if kouspam_private.kouspam_session_user() is null then
    raise exception 'Invalid session' using errcode = 'PT401';
  end if;
  if not public.kouspam_admin_ready() then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  return query
    select p.user_id, p.display_name, p.role, p.driver_requested, p.created_at
    from public.kouspam_profiles p
    where p_before is null or (p.created_at, p.user_id) < (p_before, p_before_id)
    order by p.created_at desc, p.user_id desc limit 25;
end;
$$;

revoke all on function public.kouspam_admin_users(timestamptz,uuid) from public, anon, authenticated, service_role;
grant execute on function public.kouspam_admin_users(timestamptz,uuid) to authenticated;
commit;
