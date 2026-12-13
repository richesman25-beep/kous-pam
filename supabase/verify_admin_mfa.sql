-- Run after the MFA migration. All three checks must return true.
select
  exists (
    select 1 from pg_class
    where oid = 'kouspam_private.kouspam_admin_factors'::regclass and relrowsecurity
  ) as approved_factors_rls,
  not exists (
    select 1 from (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
    where has_table_privilege(r.role_name, 'kouspam_private.kouspam_admin_factors',
      'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
      or has_function_privilege(r.role_name, 'kouspam_private.kouspam_admin_mfa(uuid)', 'EXECUTE')
  ) as internal_access_denied,
  has_function_privilege('authenticated', 'public.kouspam_admin_ready()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.kouspam_admin_ready()', 'EXECUTE')
    and not has_function_privilege('service_role', 'public.kouspam_admin_ready()', 'EXECUTE')
    as readiness_rpc_authenticated_only;
