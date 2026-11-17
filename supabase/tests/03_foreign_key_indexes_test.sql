-- Every foreign key has an index on its columns, or a listed reason (PLAN.md, section 4; the
-- performance review, 13 Nov 2026). Supabase's advisors rate an unindexed foreign key as
-- information only, so CI's advisor run can't catch it; this test does.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

-- Foreign keys left unindexed on purpose, each named by table and constraint, with its reason:
-- none yet.
create temporary table unindexed_on_purpose (foreign_key text, reason text) on commit drop;

-- A foreign key counts as indexed when a valid index without a WHERE clause has exactly its
-- columns as its leading key columns; INCLUDE columns don't count.
create function pg_temp.unindexed_foreign_keys() returns setof text
language sql
as $$
  select c.conrelid::regclass::text || ' ' || c.conname
  from pg_constraint c
  join pg_namespace n on n.oid = c.connamespace
  where c.contype = 'f'
    and n.nspname in ('public', 'private')
    and not exists (
      select
      from pg_index i
      where i.indrelid = c.conrelid
        and i.indisvalid
        and i.indpred is null
        and i.indnkeyatts >= cardinality(c.conkey)
        and (select array_agg(k order by k) from unnest((i.indkey::int2[])[0:cardinality(c.conkey) - 1]) as k)
          = (select array_agg(k order by k) from unnest(c.conkey) as k)
    )
    and not exists (
      select from unindexed_on_purpose u where u.foreign_key = c.conrelid::regclass::text || ' ' || c.conname
    )
$$;

select is_empty('select * from pg_temp.unindexed_foreign_keys()', 'every foreign key has an index on its columns, or a listed reason');

-- The check itself: it catches an unindexed foreign key, still catches it when the only index is
-- partial, and lets it go once a full index exists.
create table public.fk_probe_parent (id integer primary key);
create table public.fk_probe_child (parent_id integer references public.fk_probe_parent (id), live boolean);
select is(
  (select count(*) from pg_temp.unindexed_foreign_keys() as k where k like '%fk_probe_child %'),
  1::bigint,
  'the check catches an unindexed foreign key'
);
create index on public.fk_probe_child (parent_id) where live;
select is(
  (select count(*) from pg_temp.unindexed_foreign_keys() as k where k like '%fk_probe_child %'),
  1::bigint,
  'a partial index does not count'
);
create index on public.fk_probe_child (parent_id);
select is(
  (select count(*) from pg_temp.unindexed_foreign_keys() as k where k like '%fk_probe_child %'),
  0::bigint,
  'a full index does'
);

select * from finish();
rollback;
