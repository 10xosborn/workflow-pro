-- The area search puts the bigger town first among equals (the owner's answer of 20 Nov 2026 in
-- docs/DECISIONS.md, "Ranking and districts now"), now that places carry GeoNames' population
-- (20261120090100_places_districts.sql). search_places() keeps 20261120090000_review_fixes.sql's
-- signature, return columns, security, search_path, escaping and grants; only its order changes.

-- Towns and areas whose name holds the search, best first, before the limit (2 letters at least):
-- the exact name, then names that start with it, then the bigger town (an unknown population
-- last), then the closest, then by name. A short exact name is always found, and the bigger town
-- comes first among equals, so "Kas" shows Kasoa and the regional capital leads the three places
-- called Wa. Wildcards in the search are taken literally.
create or replace function public.search_places(p_query text)
returns table (id uuid, name text, region text, district text)
language sql
stable
set search_path = ''
as $$
  with q as (
    select btrim(coalesce(p_query, '')) as text,
           replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') as literal
  )
  select pl.id, pl.name, pl.region, pl.district
  from public.places pl, q
  where char_length(q.text) >= 2
    and pl.name ilike '%' || q.literal || '%'
  order by lower(pl.name) = lower(q.text) desc,
           pl.name ilike q.literal || '%' desc,
           pl.population desc nulls last,
           extensions.similarity(pl.name, q.text) desc,
           pl.name
  limit 8;
$$;
