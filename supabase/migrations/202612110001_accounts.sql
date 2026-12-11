begin;

create type public.kouspam_role as enum ('passenger', 'driver', 'admin');

create table public.kouspam_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  phone text check (phone is null or phone ~ '^[+]509[0-9]{8}$'),
  language text not null default 'fr' check (language in ('fr', 'ht')),
  role public.kouspam_role not null default 'passenger',
  driver_requested boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.kouspam_profiles enable row level security;
revoke all on public.kouspam_profiles from public, anon, authenticated;

create function public.kouspam_new_user() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.kouspam_profiles (user_id, language)
  values (new.id, case when new.raw_user_meta_data->>'language' = 'ht' then 'ht' else 'fr' end);
  return new;
end;
$$;

revoke all on function public.kouspam_new_user() from public, anon, authenticated;
create trigger kouspam_new_user
after insert on auth.users for each row execute function public.kouspam_new_user();

insert into public.kouspam_profiles (user_id)
select id from auth.users on conflict (user_id) do nothing;

-- GoTrue deletes these sessions on sign-out. A signed access token alone
-- cannot keep accessing account data after its server session is revoked.
create function public.kouspam_session_user() returns uuid
language sql stable security definer set search_path = ''
as $$
  select s.user_id from auth.sessions s
  where s.user_id = (select auth.uid())
    and s.id::text = auth.jwt()->>'session_id'
$$;
revoke all on function public.kouspam_session_user() from public, anon, authenticated;

create function public.kouspam_profile()
returns table (display_name text, phone text, language text, role public.kouspam_role, driver_requested boolean)
language sql stable security definer set search_path = ''
as $$
  select p.display_name, p.phone, p.language, p.role, p.driver_requested
  from public.kouspam_profiles p where p.user_id = (select public.kouspam_session_user())
$$;

create function public.kouspam_update_profile(p_name text, p_language text, p_phone text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if public.kouspam_session_user() is null or p_name is null or p_language is null
     or char_length(trim(p_name)) not between 1 and 80
     or p_language not in ('fr', 'ht')
     or (p_phone is not null and p_phone !~ '^[+]509[0-9]{8}$') then
    raise exception 'Invalid profile';
  end if;
  update public.kouspam_profiles
  set display_name = trim(p_name), language = p_language, phone = p_phone
  where user_id = public.kouspam_session_user();
end;
$$;

create function public.kouspam_request_driver()
returns void language sql security definer set search_path = ''
as $$
  update public.kouspam_profiles set driver_requested = true
  where user_id = (select public.kouspam_session_user()) and role = 'passenger'
$$;

create function public.kouspam_admin_users(p_before timestamptz default null, p_before_id uuid default null)
returns table (user_id uuid, display_name text, role public.kouspam_role, driver_requested boolean, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.kouspam_profiles p where p.user_id = (select public.kouspam_session_user()) and p.role = 'admin'
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  return query
    select p.user_id, p.display_name, p.role, p.driver_requested, p.created_at
    from public.kouspam_profiles p
    where p_before is null or (p.created_at, p.user_id) < (p_before, p_before_id)
    order by p.created_at desc, p.user_id desc limit 25;
end;
$$;

create index kouspam_profiles_page on public.kouspam_profiles (created_at desc, user_id desc);

revoke all on function public.kouspam_profile(), public.kouspam_update_profile(text,text,text),
  public.kouspam_request_driver(), public.kouspam_admin_users(timestamptz,uuid) from public, anon, authenticated;
grant execute on function public.kouspam_profile(), public.kouspam_update_profile(text,text,text),
  public.kouspam_request_driver(), public.kouspam_admin_users(timestamptz,uuid) to authenticated;

commit;
