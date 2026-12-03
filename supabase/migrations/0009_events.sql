-- Flow: calendar events.
--
-- An event is on one day (start_date), at a time (start_time, optional end_time) or all day
-- (start_time null). It can repeat with the same shapes as tasks, minus "N days a week":
--   {"kind": "daily"} | {"kind": "weekly", "every": 1|2} | {"kind": "monthly"}
-- For a repeating event, start_date is the first occurrence and sets the weekday / day of month.
-- ended_on stops a series from that day on ("delete all future"; "edit all future" ends the old
-- series there and starts a new one).
--
-- event_exceptions changes one occurrence of a repeating event, keyed by the day it was
-- originally on: either cancelled, or a full copy of that occurrence with its own day, times,
-- title, location and notes (moved to Friday, a different studio this week, ...).

create table if not exists public.events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 500),
  notes       text,
  location    text check (location is null or char_length(location) <= 500),
  start_date  date not null,
  start_time  time,                 -- null = all day
  end_time    time,                 -- optional; only with a start_time
  recurrence  jsonb,                -- null = one-off
  ended_on    date,                 -- repeating events: no occurrences from this day on
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint events_times check (end_time is null or (start_time is not null and end_time >= start_time)),
  constraint events_recurrence_shape check (
    recurrence is null
    or (recurrence->>'kind' = 'daily')
    or (recurrence->>'kind' = 'weekly' and (recurrence->>'every')::int between 1 and 52)
    or (recurrence->>'kind' = 'monthly')
  )
);

create index if not exists events_user_start_idx on public.events (user_id, start_date);

drop trigger if exists events_set_updated_at on public.events;
create trigger events_set_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

create table if not exists public.event_exceptions (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_id       uuid not null references public.events (id) on delete cascade,
  original_date  date not null,     -- the occurrence this replaces
  cancelled      boolean not null default false,
  -- The occurrence as it now is (unused when cancelled):
  date           date,
  start_time     time,
  end_time       time,
  title          text check (title is null or char_length(title) between 1 and 500),
  location       text check (location is null or char_length(location) <= 500),
  notes          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (event_id, original_date),
  constraint event_exceptions_shape check (cancelled or (date is not null and title is not null)),
  constraint event_exceptions_times check (end_time is null or (start_time is not null and end_time >= start_time))
);

create index if not exists event_exceptions_user_idx on public.event_exceptions (user_id);

drop trigger if exists event_exceptions_set_updated_at on public.event_exceptions;
create trigger event_exceptions_set_updated_at
  before update on public.event_exceptions
  for each row execute function public.set_updated_at();

-- Lookup for the exceptions policies, without re-running the events policies (see 0007).
create or replace function public.is_own_event(event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.events e where e.id = event and e.user_id = (select auth.uid()));
$$;

revoke all on function public.is_own_event(uuid) from public;
grant execute on function public.is_own_event(uuid) to authenticated;

-- Row level security: users only see and touch their own events and exceptions.
alter table public.events enable row level security;
alter table public.event_exceptions enable row level security;

drop policy if exists "Users read own events"   on public.events;
drop policy if exists "Users insert own events" on public.events;
drop policy if exists "Users update own events" on public.events;
drop policy if exists "Users delete own events" on public.events;

create policy "Users read own events"   on public.events for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own events" on public.events for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own events" on public.events for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own events" on public.events for delete to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Users read own event exceptions"   on public.event_exceptions;
drop policy if exists "Users insert own event exceptions" on public.event_exceptions;
drop policy if exists "Users update own event exceptions" on public.event_exceptions;
drop policy if exists "Users delete own event exceptions" on public.event_exceptions;

create policy "Users read own event exceptions" on public.event_exceptions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own event exceptions" on public.event_exceptions
  for insert to authenticated with check ((select auth.uid()) = user_id and public.is_own_event(event_id));
create policy "Users update own event exceptions" on public.event_exceptions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.is_own_event(event_id));
create policy "Users delete own event exceptions" on public.event_exceptions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- This project doesn't auto-grant new tables.
grant select, insert, update, delete on public.events to authenticated;
grant select, insert, update, delete on public.event_exceptions to authenticated;
