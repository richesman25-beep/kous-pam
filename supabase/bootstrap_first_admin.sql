-- Operator-only script. Run manually in Supabase SQL Editor, outside migrations.
-- Replace the all-zero account and primary factor UUIDs. Set a backup UUID or leave null.
begin;

lock table public.kouspam_profiles in share row exclusive mode;

do $$
declare
  target uuid := '00000000-0000-0000-0000-000000000000';
  primary_factor uuid := '00000000-0000-0000-0000-000000000000';
  backup_factor uuid := null;
  approved_count integer;
begin
  if target = '00000000-0000-0000-0000-000000000000'::uuid
     or primary_factor = '00000000-0000-0000-0000-000000000000'::uuid
     or primary_factor = backup_factor then
    raise exception 'Set the verified account and approved, distinct factor UUIDs';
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

  -- Approve only the UUIDs independently checked by the operator.
  insert into kouspam_private.kouspam_admin_factors (user_id, factor_id)
  select target, f.id from auth.mfa_factors f
  where f.user_id = target and f.status = 'verified' and f.factor_type = 'totp'
    and f.id in (primary_factor, backup_factor);
  get diagnostics approved_count = row_count;
  if approved_count <> (case when backup_factor is null then 1 else 2 end) then
    raise exception 'Every approved factor must belong to this account and be a verified TOTP factor';
  end if;

  -- Supabase Auth deletes these rows when signing out all sessions.
  -- Revoke old passenger sessions in the same transaction as the promotion.
  delete from auth.sessions where user_id = target;
  update public.kouspam_profiles set role = 'admin' where user_id = target;
end;
$$;

commit;
