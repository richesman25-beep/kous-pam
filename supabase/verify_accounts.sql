-- Run after 202612110001_accounts.sql. Every returned "ok" must be true.
with browser_roles(name) as (
  values ('anon'), ('authenticated'), ('service_role')
), public_rpc(fn) as (
  values
    ('public.kouspam_profile()'::regprocedure),
    ('public.kouspam_update_profile(text,text,text)'::regprocedure),
    ('public.kouspam_request_driver()'::regprocedure),
    ('public.kouspam_admin_users(timestamptz,uuid)'::regprocedure)
), private_rpc(fn) as (
  values
    ('kouspam_private.kouspam_new_user()'::regprocedure),
    ('kouspam_private.kouspam_session_user()'::regprocedure)
), checks(name, ok) as (
  select 'RLS active', c.relrowsecurity
  from pg_class c where c.oid = 'public.kouspam_profiles'::regclass
  union all
  select 'Table inaccessible aux rôles API', not exists (
    select 1 from browser_roles r
    where has_table_privilege(r.name, 'public.kouspam_profiles',
      'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  )
  union all
  select 'Schéma et fonctions internes inaccessibles', not exists (
    select 1 from browser_roles r cross join private_rpc f
    where has_schema_privilege(r.name, 'kouspam_private', 'USAGE')
       or has_function_privilege(r.name, f.fn, 'EXECUTE')
  )
  union all
  select 'RPC publiques réservées à authenticated', not exists (
    select 1 from public_rpc f
    where not has_function_privilege('authenticated', f.fn, 'EXECUTE')
       or has_function_privilege('anon', f.fn, 'EXECUTE')
       or has_function_privilege('service_role', f.fn, 'EXECUTE')
  )
  union all
  select 'SECURITY DEFINER et search_path vide', not exists (
    select 1 from (select fn from public_rpc union all select fn from private_rpc) f
    join pg_proc p on p.oid = f.fn
    where not p.prosecdef
       or not coalesce(p.proconfig && array['search_path=""', 'search_path='], false)
  )
  union all
  select 'Déclencheur Auth actif', exists (
    select 1 from pg_trigger
    where tgrelid = 'auth.users'::regclass and tgname = 'kouspam_new_user'
      and tgfoid = 'kouspam_private.kouspam_new_user()'::regprocedure
      and tgenabled in ('O', 'A')
  )
)
select name as verification, ok from checks order by name;
