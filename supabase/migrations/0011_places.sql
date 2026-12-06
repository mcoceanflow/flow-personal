-- Flow: places.
--
-- `places` is Flow's own list of places you've been (a theater, a friend's house, the gym).
-- Events point at a place (place_id), so every event at "The Fox" stays together however the
-- name was typed. The old `location` text column is kept and still holds the place's name,
-- so everything that shows a location keeps working; renaming a place updates it too.
--
-- address, latitude, longitude and maps_id are empty for now. They're there so a place can
-- later be matched to the real place on Apple Maps (and shown on a map) without changing
-- which events it holds.
--
-- A changed occurrence of a repeating event (event_exceptions) can be somewhere else that
-- week, so it gets its own place_id too.

create table if not exists public.places (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 500),
  address     text check (address is null or char_length(address) <= 1000),
  latitude    double precision check (latitude is null or latitude between -90 and 90),
  longitude   double precision check (longitude is null or longitude between -180 and 180),
  maps_id     text check (maps_id is null or char_length(maps_id) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists places_user_idx on public.places (user_id);

drop trigger if exists places_set_updated_at on public.places;
create trigger places_set_updated_at
  before update on public.places
  for each row execute function public.set_updated_at();

-- Deleting a place leaves its events (they just lose the place).
alter table public.events add column if not exists place_id uuid references public.places (id) on delete set null;
alter table public.event_exceptions add column if not exists place_id uuid references public.places (id) on delete set null;
create index if not exists events_place_idx on public.events (place_id);
create index if not exists event_exceptions_place_idx on public.event_exceptions (place_id);

-- Lookup for the events policies, without re-running the places policies (see 0007).
create or replace function public.is_own_place(place uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.places p where p.id = place and p.user_id = (select auth.uid()));
$$;

revoke all on function public.is_own_place(uuid) from public;
grant execute on function public.is_own_place(uuid) to authenticated;

alter table public.places enable row level security;

drop policy if exists "Users read own places"   on public.places;
drop policy if exists "Users insert own places" on public.places;
drop policy if exists "Users update own places" on public.places;
drop policy if exists "Users delete own places" on public.places;

create policy "Users read own places"   on public.places for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own places" on public.places for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own places" on public.places for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own places" on public.places for delete to authenticated using ((select auth.uid()) = user_id);

-- Events and changed occurrences may only point at your own places.
drop policy if exists "Users insert own events" on public.events;
drop policy if exists "Users update own events" on public.events;
create policy "Users insert own events" on public.events for insert to authenticated
  with check ((select auth.uid()) = user_id and (place_id is null or public.is_own_place(place_id)));
create policy "Users update own events" on public.events for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (place_id is null or public.is_own_place(place_id)));

drop policy if exists "Users insert own event exceptions" on public.event_exceptions;
drop policy if exists "Users update own event exceptions" on public.event_exceptions;
create policy "Users insert own event exceptions" on public.event_exceptions
  for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_own_event(event_id)
              and (place_id is null or public.is_own_place(place_id)));
create policy "Users update own event exceptions" on public.event_exceptions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_own_event(event_id)
              and (place_id is null or public.is_own_place(place_id)));

grant select, insert, update, delete on public.places to authenticated;

-- Turn the locations typed so far into places: one per person per name (ignoring case and
-- spaces at the ends), linked to every event and changed occurrence with that name.
-- The location text itself is left as it was.
with typed as (
  select user_id, trim(location) as name from public.events where nullif(trim(location), '') is not null
  union all
  select user_id, trim(location) from public.event_exceptions where nullif(trim(location), '') is not null
),
names as (
  select distinct on (user_id, lower(name)) user_id, name from typed order by user_id, lower(name), name
)
insert into public.places (user_id, name)
select n.user_id, n.name from names n
where not exists (
  select 1 from public.places p where p.user_id = n.user_id and lower(p.name) = lower(n.name)
);

update public.events e set place_id = p.id
from public.places p
where e.place_id is null and p.user_id = e.user_id and lower(p.name) = lower(trim(e.location));

update public.event_exceptions x set place_id = p.id
from public.places p
where x.place_id is null and p.user_id = x.user_id and lower(p.name) = lower(trim(x.location));
