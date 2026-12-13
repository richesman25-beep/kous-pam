-- Operator-only script. Run manually in Supabase SQL Editor, outside migrations.
-- Replace the all-zero UUID with the independently verified account UUID.
begin;

lock table public.kouspam_profiles in share row exclusive mode;

do $$
declare
  target uuid := '00000000-0000-0000-0000-000000000000';
begin
  if target = '00000000-0000-0000-0000-000000000000'::uuid then
    raise exception 'Set the verified account UUID before running this script';
  end if;

  if exists (select 1 from public.kouspam_profiles where role = 'admin') then
    raise exception 'An administrator already exists';
  end if;

  if not exists (
    select 1
    from auth.users u
    join public.kouspam_profiles p on p.user_id = u.id
    where u.id = target
      and u.email_confirmed_at is not null
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= statement_timestamp())
      and p.role = 'passenger'
    for update of u, p
  ) then
    raise exception 'The verified and enabled passenger account was not found';
  end if;

  -- Supabase Auth deletes these rows when signing out all sessions.
  -- Revoke old passenger sessions in the same transaction as the promotion.
  delete from auth.sessions where user_id = target;
  update public.kouspam_profiles set role = 'admin' where user_id = target;
end;
$$;

commit;
