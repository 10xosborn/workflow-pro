-- Every PL/pgSQL trigger function compiles against the table it fires on (PLAN.md, section 3:
-- PL/pgSQL resolves a name only when its branch runs). `supabase db lint` skips trigger functions,
-- because plpgsql_check needs the table to check them against, so this test checks each trigger on
-- our tables, and each of our functions that fires on a table of Supabase's (auth.users).
begin;
create extension if not exists pgtap with schema extensions;
create extension if not exists plpgsql_check with schema extensions;
select plan(4);

create function pg_temp.trigger_errors() returns setof text
language sql
as $$
  select format('%s on %s: %s', t.tgname, t.tgrelid::regclass, r.message)
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
  join pg_language l on l.oid = p.prolang
  cross join lateral plpgsql_check_function_tb(t.tgfoid, t.tgrelid) as r
  where not t.tgisinternal
    and (n.nspname in ('public', 'private') or p.pronamespace in ('public'::regnamespace, 'private'::regnamespace))
    and l.lanname = 'plpgsql'
    and r.level = 'error'
$$;

select is_empty('select * from pg_temp.trigger_errors()', 'every trigger function compiles against its table');

-- The profile triggers on auth.users are in place, so every sign-up gets a profile.
select is(
  array(
    select t.tgname::text
    from pg_trigger t
    join pg_proc p on p.oid = t.tgfoid
    where t.tgrelid = 'auth.users'::regclass and p.pronamespace = 'private'::regnamespace
    order by 1
  ),
  array['wfp_profile_on_delete', 'wfp_profile_on_insert', 'wfp_profile_on_update'],
  'the profile triggers on auth.users are in place'
);

-- The check itself: a trigger that writes a column its table lacks is caught, and the
-- foundation's updated_at trigger passes on a table that has the column.
create table public.trigger_probe (id integer, updated_at timestamptz);
create function public.trigger_probe_broken() returns trigger
language plpgsql
as $$
begin
  new.nope := 1;
  return new;
end;
$$;
create trigger trigger_probe_broken before update on public.trigger_probe for each row execute function public.trigger_probe_broken();
create trigger trigger_probe_updated_at before update on public.trigger_probe for each row execute function private.set_updated_at();

select is(
  (select count(*) from pg_temp.trigger_errors() as e where e like 'trigger_probe_broken %'),
  1::bigint,
  'the check catches a trigger that writes a column its table lacks'
);
select is(
  (select count(*) from pg_temp.trigger_errors() as e where e like 'trigger_probe_updated_at %'),
  0::bigint,
  'set_updated_at passes on a table with updated_at'
);

select * from finish();
rollback;
