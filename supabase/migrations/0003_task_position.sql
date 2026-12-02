-- Flow: manual task order (press and hold to drag a task up or down).
-- Run this once in the Supabase dashboard (SQL Editor -> New query -> paste -> Run).
--
-- Each task gets a "position" number; lists sort by it, lowest first. New tasks get
-- the current time as their position, so they land at the bottom. Dragging a task
-- sets its position halfway between its new neighbours. Completing a task never
-- changes its position, so un-completing it puts it back where it was.
--
-- Existing table grants and row level security (0001, 0002) already cover new columns.

alter table public.tasks add column if not exists position double precision;

update public.tasks
set position = extract(epoch from created_at)
where position is null;

alter table public.tasks alter column position set default extract(epoch from now());
alter table public.tasks alter column position set not null;
