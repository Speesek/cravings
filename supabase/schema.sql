-- Cravings database (run once in Supabase: SQL Editor -> New query -> paste -> Run)
-- The server talks to these tables with the service key. Browsers never touch them
-- directly, so every table has row-level security ON with no public policies.
--
-- What we store is OUR data: place IDs (Google allows storing these indefinitely),
-- the search box each place was found in, dish lists read from restaurants' own
-- menus, and players' ratings. We never store Google's names, hours, ratings,
-- reviews, photos or coordinates.

create table if not exists cells (
  id          text primary key,            -- grid square, e.g. "1544:-2505"
  scanned_at  timestamptz,
  place_count int default 0
);

create table if not exists places (
  place_id    text primary key,            -- Google place ID
  cell        text not null references cells(id),
  lat         double precision not null,   -- center of the search box it was found in (approximate)
  lng         double precision not null,
  status      text not null default 'new', -- new | ready | nomenu | closed | error
  kind        text,                        -- food | coffee | sweets
  family      text,                        -- our cuisine family (pizza, coffee, seafood, ...)
  chain       text,                        -- chain slug when it's a chain location
  site_name   text,                        -- name as written on the restaurant's own website
  price_band  int default 0,               -- 1-3 from the restaurant's own menu prices, 0 = unknown
  tries       int default 0,
  built_at    timestamptz,
  created_at  timestamptz default now()
);
alter table places add column if not exists fast boolean default false; -- fast food (Google type or a fast-food chain)
create index if not exists places_cell on places(cell);
create index if not exists places_status on places(status);

create table if not exists chains (
  slug        text primary key,
  name        text not null,
  status      text not null default 'new',  -- new | ready | error
  built_at    timestamptz
);

create table if not exists dishes (
  id          bigserial primary key,
  place_id    text references places(place_id) on delete cascade,
  chain       text references chains(slug) on delete cascade,
  name        text not null,
  descr       text default '',
  tags        text not null,               -- space-separated app tags
  family      text not null,
  source      text not null default 'menu', -- menu | menu-pdf | player
  created_at  timestamptz default now(),
  check (place_id is not null or chain is not null)
);
create index if not exists dishes_place on dishes(place_id);
create index if not exists dishes_chain on dishes(chain);

-- Small JSON documents the app saves per player: taste profile, ratings, partner.
create table if not exists docs (
  path        text primary key,            -- data/users/<uid>/taste | votes/<uid>
  uid         uuid not null,
  data        jsonb not null,
  updated_at  timestamptz default now()
);
create index if not exists docs_uid on docs(uid);

-- Counters for daily limits: "u:<uid>:<yyyy-mm-dd>" picks, "g:details:<day>", "g:builds:<day>"
create table if not exists counters (
  k text primary key,
  n int not null default 0
);

create or replace function bump(p_k text, p_by int default 1) returns int
language sql as $$
  insert into counters(k, n) values (p_k, p_by)
  on conflict (k) do update set n = counters.n + p_by
  returning n;
$$;

alter table cells    enable row level security;
alter table places   enable row level security;
alter table chains   enable row level security;
alter table dishes   enable row level security;
alter table docs     enable row level security;
alter table counters enable row level security;
-- No policies: only the server (service key) can read or write.

-- The server's secret key needs these. Some projects don't grant them automatically.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on function bump(text, int) to service_role;
