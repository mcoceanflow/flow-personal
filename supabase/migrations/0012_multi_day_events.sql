-- Flow: events that last several days (a trip from the 7th to the 15th, a flight that lands
-- the next morning).
--
-- end_date is the last day the event is on; null = it ends on the day it starts (every event
-- made before this migration). An all-day event covers every day from its start to end_date.
-- A timed one starts at start_time on its first day and ends at end_time on end_date, so
-- end_time may be earlier than start_time when end_date is a later day.
--
-- Repeating events keep the same length each time: an occurrence on day D ends on
-- D + (end_date - start_date). event_exceptions gets its own end_date for a changed
-- occurrence (null = ends on its own `date`).

alter table public.events add column if not exists end_date date;
alter table public.event_exceptions add column if not exists end_date date;

alter table public.events drop constraint if exists events_end_date;
alter table public.events add constraint events_end_date
  check (end_date is null or end_date >= start_date);

alter table public.events drop constraint if exists events_times;
alter table public.events add constraint events_times check (
  end_time is null
  or (start_time is not null and (end_time >= start_time or coalesce(end_date, start_date) > start_date))
);

alter table public.event_exceptions drop constraint if exists event_exceptions_end_date;
alter table public.event_exceptions add constraint event_exceptions_end_date
  check (end_date is null or (date is not null and end_date >= date));

alter table public.event_exceptions drop constraint if exists event_exceptions_times;
alter table public.event_exceptions add constraint event_exceptions_times check (
  end_time is null
  or (start_time is not null and (end_time >= start_time or coalesce(end_date, date) > date))
);

-- No new tables or policies: the existing row level security and grants cover the new columns.
