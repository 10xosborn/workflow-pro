-- Places and trades (PLAN.md section 4.2), brought forward from slice 1.2 by P2 (build sheet, step
-- 1): a project's area and approximate site point come from `places`, and each crew record names a
-- trade. The places themselves arrive in the next migration, from GeoNames.

-- Trigram search on place names, so "kaso" finds Kasoa (section 4.2's trigram index).
create extension if not exists pg_trgm with schema extensions;

create type public.place_kind as enum ('town', 'area');

-- A Ghana town or an area of one (section 4.2). It replaces a paid geocoding API (OPEN-12): the
-- area field searches it, and its point is a project's approximate site point until the pin.
create table public.places (
  id uuid primary key default gen_random_uuid(),
  geonames_id integer,
  name text not null,
  region text not null,
  district text,
  kind public.place_kind not null,
  point extensions.geography(Point, 4326) not null,
  created_at timestamptz not null default now(),
  constraint places_geonames_id_key unique (geonames_id),
  constraint places_name_check check (name = btrim(name) and char_length(name) between 1 and 120 and name !~ '[[:cntrl:]]'),
  constraint places_region_check check (region = btrim(region) and char_length(region) between 1 and 60),
  constraint places_district_check check (district is null or (district = btrim(district) and char_length(district) between 1 and 80))
);
create index places_point_idx on public.places using gist (point);
create index places_name_trgm_idx on public.places using gin (name extensions.gin_trgm_ops);

-- The building trades (section 4.2). `glyph_key` is the app's trade key, which picks the trade's
-- glyph and its `trade.*` line; the admin adds trades in 1.11.
create table public.trades (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  name_key text not null,
  glyph_key text not null,
  aliases text[] not null default '{}',
  active boolean not null default true,
  sort integer not null,
  created_at timestamptz not null default now(),
  constraint trades_slug_key unique (slug),
  constraint trades_glyph_key_key unique (glyph_key),
  constraint trades_slug_check check (slug ~ '^[a-z][a-z_]*$'),
  constraint trades_name_key_check check (name_key = 'trade.' || glyph_key),
  constraint trades_glyph_key_check check (glyph_key ~ '^[a-z][A-Za-z]*$')
);

-- The trades the app's glyphs draw (DESIGN.md; `TradeKey` in apps/mobile). The aliases are what
-- people call the same work, for search later (section 4.2's example: steel bender, steel fixer).
insert into public.trades (slug, name_key, glyph_key, aliases, sort) values
  ('mason', 'trade.mason', 'mason', '{block layer,bricklayer}', 10),
  ('foreman', 'trade.foreman', 'foreman', '{site foreman}', 20),
  ('labourer', 'trade.labourer', 'labourer', '{helper}', 30),
  ('steel_bender', 'trade.steelBender', 'steelBender', '{steel fixer,iron bender}', 40),
  ('carpenter', 'trade.carpenter', 'carpenter', '{}', 50),
  ('plumber', 'trade.plumber', 'plumber', '{}', 60),
  ('electrician', 'trade.electrician', 'electrician', '{}', 70),
  ('painter', 'trade.painter', 'painter', '{}', 80),
  ('tiler', 'trade.tiler', 'tiler', '{}', 90),
  ('welder', 'trade.welder', 'welder', '{}', 100),
  ('surveyor', 'trade.surveyor', 'surveyor', '{}', 110);

-- Both are reference lists every signed-in user reads (section 8); only migrations and, later, the
-- admin's commands write them.
alter table public.places enable row level security;
alter table public.trades enable row level security;
grant select on public.places to authenticated;
grant select on public.trades to authenticated;
create policy places_select on public.places for select to authenticated using (true);
create policy trades_select on public.trades for select to authenticated using (true);
