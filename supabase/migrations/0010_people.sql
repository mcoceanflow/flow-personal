-- Flow: people, and who was at each event.
--
-- `people` is Flow's own short list of people you've added (not your whole address book).
-- contact_id optionally links a person to the iPhone contact they were picked from; it's a
-- device-local identifier, only used to find that contact again on the phone.
-- `event_people` links people to events (many people per event). For a repeating event the
-- people belong to the series, so they show on every occurrence.

create table if not exists public.people (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 200),
  contact_id  text check (contact_id is null or char_length(contact_id) <= 200),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists people_user_idx on public.people (user_id);
-- One Flow person per phone contact.
create unique index if not exists people_user_contact_idx on public.people (user_id, contact_id)
  where contact_id is not null;

drop trigger if exists people_set_updated_at on public.people;
create trigger people_set_updated_at
  before update on public.people
  for each row execute function public.set_updated_at();

create table if not exists public.event_people (
  event_id    uuid not null references public.events (id) on delete cascade,
  person_id   uuid not null references public.people (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (event_id, person_id)
);

create index if not exists event_people_person_idx on public.event_people (person_id);
create index if not exists event_people_user_idx on public.event_people (user_id);

-- Lookup for the event_people policies, without re-running the people policies (see 0007).
create or replace function public.is_own_person(person uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.people p where p.id = person and p.user_id = (select auth.uid()));
$$;

revoke all on function public.is_own_person(uuid) from public;
grant execute on function public.is_own_person(uuid) to authenticated;

alter table public.people enable row level security;
alter table public.event_people enable row level security;

drop policy if exists "Users read own people"   on public.people;
drop policy if exists "Users insert own people" on public.people;
drop policy if exists "Users update own people" on public.people;
drop policy if exists "Users delete own people" on public.people;

create policy "Users read own people"   on public.people for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own people" on public.people for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own people" on public.people for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own people" on public.people for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users read own event people"   on public.event_people;
drop policy if exists "Users insert own event people" on public.event_people;
drop policy if exists "Users delete own event people" on public.event_people;

create policy "Users read own event people" on public.event_people
  for select to authenticated using ((select auth.uid()) = user_id);
-- Both the event and the person must be yours.
create policy "Users insert own event people" on public.event_people
  for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_own_event(event_id) and public.is_own_person(person_id));
create policy "Users delete own event people" on public.event_people
  for delete to authenticated using ((select auth.uid()) = user_id);

-- This project doesn't auto-grant new tables. (Links are only added or removed, never edited.)
grant select, insert, update, delete on public.people to authenticated;
grant select, insert, delete on public.event_people to authenticated;
