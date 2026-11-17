-- The foundation's rules (PLAN.md, section 3): the extensions are in place, `private` is out of the
-- Data API roles' reach, and nothing new is callable or writable unless granted by name.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- The extensions, with PostGIS and pg_net out of `public`.
select ok(exists (select from pg_extension where extname = 'postgis'), 'PostGIS is installed');
select ok(exists (select from pg_extension where extname = 'pg_cron'), 'pg_cron is installed');
select ok(exists (select from pg_extension where extname = 'pg_net'), 'pg_net is installed');
select is((select extnamespace::regnamespace::text from pg_extension where extname = 'postgis'), 'extensions', 'PostGIS lives in extensions');
select is((select extnamespace::regnamespace::text from pg_extension where extname = 'pg_net'), 'extensions', 'pg_net is registered in extensions');

-- The private schema is out of the Data API roles' reach.
select ok(not has_schema_privilege('anon', 'private', 'usage'), 'anon cannot use the private schema');
select ok(not has_schema_privilege('authenticated', 'private', 'usage'), 'authenticated cannot use the private schema');

-- Every function of ours in the schemas the Data API exposes is on this list, with its definer flag
-- and the roles that may call it; and authenticated may call only the RLS helpers in `private`,
-- which policies call (section 3). Both lists are empty until the first commands and helpers arrive
-- with sign-in. Supabase's own functions there belong to it, not to `postgres`, so they're left out.
create temporary table allowed_functions (signature text, security_definer boolean, callers text[]) on commit drop;
create temporary table allowed_helpers (signature text) on commit drop;

select is_empty(
  $$
    select
      p.oid::regprocedure::text,
      p.prosecdef,
      array(
        select case when a.grantee = 0 then 'public' else a.grantee::regrole::text end
        from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
        where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner
        order by 1
      )
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'graphql_public')
      and p.proowner = 'postgres'::regrole
      and not exists (select from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
    except
    select signature, security_definer, callers from allowed_functions
  $$,
  'every function in the exposed schemas is on the allowlist, with its definer flag and callers'
);

select is_empty(
  $$
    select p.oid::regprocedure::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')
    except
    select signature from allowed_helpers
  $$,
  'authenticated may call no System function in private'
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

select ok(not has_table_privilege('anon', 'public.grants_probe', 'select, insert, update, delete'), 'a new table grants anon nothing');
select ok(not has_table_privilege('authenticated', 'public.grants_probe', 'select, insert, update, delete'), 'a new table grants authenticated nothing');
select ok(not has_sequence_privilege('authenticated', 'public.grants_probe_seq', 'usage, select, update'), 'a new sequence grants authenticated nothing');
select ok(not has_function_privilege('anon', 'public.grants_probe_fn()', 'execute'), 'a new function grants anon nothing');
select ok(not has_function_privilege('authenticated', 'public.grants_probe_fn()', 'execute'), 'a new function grants authenticated nothing');
select ok(
  not exists (
    select
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) as a
    where p.oid = 'public.grants_probe_fn()'::regprocedure and a.grantee = 0 and a.privilege_type = 'EXECUTE'
  ),
  'a new function grants PUBLIC no execute'
);

select * from finish();
rollback;
