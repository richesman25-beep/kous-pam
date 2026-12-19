-- Operator-only recovery. Replace the all-zero UUID with the verified affected account.
-- The operation removes privileges and sessions. It never grants AAL2 or removes factors.
begin;
lock table public.kouspam_profiles in share row exclusive mode;

do $$
declare
  target uuid := '00000000-0000-0000-0000-000000000000';
begin
  if target = '00000000-0000-0000-0000-000000000000'::uuid then
    raise exception 'Set the independently verified administrator UUID';
  end if;

  update public.kouspam_profiles set role = 'passenger'
  where user_id = target and role = 'admin';
  if not found then
    raise exception 'The selected user is not an administrator';
  end if;

  delete from kouspam_private.kouspam_admin_factors where user_id = target;
  delete from auth.sessions where user_id = target;
end;
$$;

commit;
