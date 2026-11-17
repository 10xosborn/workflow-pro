-- The foundation's rules (PLAN.md, section 3): the extensions are in place, `private` is out of the
-- Data API roles' reach, and nothing new is callable or writable unless granted by name.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

-- The extensions, with PostGIS and pg_net out of `public`.
select ok(exists (select from pg_extension where extname = 'postgis'), 'PostGIS is installed');
select ok(exists (select from pg_extension where extname = 'pg_cron'), 'pg_cron is installed');
select ok(exists (select from pg_extension where extname = 'pg_net'), 'pg_net is installed');
select is((select extnamespace::regnamespace::text from pg_extension where extname = 'postgis'), 'extensions', 'PostGIS lives in extensions');
select is((select extnamespace::regnamespace::text from pg_extension where extname = 'pg_net'), 'extensions', 'pg_net is registered in extensions');

-- The private schema is out of every Data API role's reach.
select is(
  array(select r from unnest(array['anon', 'authenticated', 'service_role']) as r where has_schema_privilege(r, 'private', 'usage')),
  array[]::text[],
  'no Data API role may use the private schema'
);

-- Every function in `public`, whoever owns it (a later `create extension` without a schema puts
-- its functions there), is on this list with its definer flag, its settings and the roles that may
-- call it. Nothing is on it yet: the first commands arrive with sign-in. Only the test tools'
-- functions are left out, pgTAP's and plpgsql_check's, wherever the test runner installed them.
create temporary table allowed_functions (description text) on commit drop;

create function pg_temp.unlisted_public_functions() returns setof text
language sql
as $$
  select format(
    '%s definer=%s config=%s callers=%s',
    'public.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
    -- ::text gives true or false; format's %s would give t or f.
    p.prosecdef::text,
    coalesce(p.proconfig::text, '{}'),
    array(
      select case when a.grantee = 0 then 'public' else a.grantee::regrole::text end
      from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
      where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner
      order by 1
    )::text
  )
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and not exists (
      select
      from pg_depend d
      join pg_extension e on e.oid = d.refobjid
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e' and e.extname in ('pgtap', 'plpgsql_check')
    )
  except
  select description from allowed_functions
$$;

select is_empty('select * from pg_temp.unlisted_public_functions()', 'every function in public is on the allowlist, with its definer flag, settings and callers');

-- graphql_public holds Supabase's own function; none of ours goes there.
select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'graphql_public'::regnamespace and p.proowner = 'postgres'::regrole $$,
  'no function of ours is in graphql_public'
);

-- No Data API role may call a System function in `private`, except the RLS helpers that policies
-- call (none yet).
create temporary table allowed_helpers (signature text) on commit drop;

select is_empty(
  $$
    select r || ' may call ' || p.oid::regprocedure::text
    from pg_proc p, unnest(array['anon', 'authenticated', 'service_role']) as r
    where p.pronamespace = 'private'::regnamespace
      and has_function_privilege(r, p.oid, 'execute')
      and not exists (select from allowed_helpers h where h.signature = p.oid::regprocedure::text)
  $$,
  'no Data API role may call a System function in private'
);

-- Called as authenticated, a System function is refused. The role switch happens inside this
-- helper, because pgTAP's own functions follow the revoked defaults and authenticated can't call
-- them; a refusal rolls the switch back with the block.
create function pg_temp.as_authenticated(p_sql text) returns text
language plpgsql
as $$
begin
  set local role authenticated;
  execute p_sql;
  reset role;
  return 'allowed';
exception when insufficient_privilege then
  return 'refused';
end;
$$;
select is(pg_temp.as_authenticated('select private.app_now()'), 'refused', 'as authenticated, a System function is refused');

-- New objects in public grant the Data API roles nothing, and new functions grant PUBLIC nothing.
create table public.grants_probe (id integer);
create sequence public.grants_probe_seq;
create function public.grants_probe_fn() returns integer language sql as 'select 1';

select is(
  array(
    select r from unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_table_privilege(r, 'public.grants_probe', 'select, insert, update, delete, truncate, references, trigger, maintain')
  ),
  array[]::text[],
  'a new table grants no Data API role anything, truncate and trigger included'
);
select is(
  array(
    select r from unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_sequence_privilege(r, 'public.grants_probe_seq', 'usage, select, update')
  ),
  array[]::text[],
  'a new sequence grants no Data API role anything'
);
select is(
  array(
    select r from unnest(array['anon', 'authenticated', 'service_role']) as r
    where has_function_privilege(r, 'public.grants_probe_fn()', 'execute')
  ),
  array[]::text[],
  'a new function grants no Data API role execute'
);
select ok(
  not exists (
    select
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
    where p.oid = 'public.grants_probe_fn()'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'a new function grants PUBLIC no execute'
);

-- The allowlist check itself: it sees the new function, with no definer flag, settings or callers.
select is(
  array(select * from pg_temp.unlisted_public_functions()),
  array['public.grants_probe_fn() definer=false config={} callers={}'],
  'the allowlist check sees a new function in public'
);

select * from finish();
rollback;
