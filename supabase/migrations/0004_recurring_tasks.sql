-- Flow: repeating tasks.
--
-- A task with a `recurrence` repeats; null means a normal one-off task. Its due_date is
-- the start date (and, for weekly/monthly, sets the weekday / day of month). Shapes:
--   {"kind": "weekly",   "every": 1}   every N weeks on the start date's weekday
--   {"kind": "monthly"}                 same day of the month as the start date
--   {"kind": "per_week", "times": 5}    a goal of N days a week, any days (weeks run Mon-Sun)
--
-- Repeating tasks never set tasks.completed_at. Each time one is done, a row goes in
-- task_completions for the day it counts toward. That log also feeds the future stats page.

alter table public.tasks add column if not exists recurrence jsonb;

alter table public.tasks drop constraint if exists tasks_recurrence_shape;
alter table public.tasks add constraint tasks_recurrence_shape check (
  recurrence is null
  or (recurrence->>'kind' = 'weekly'   and (recurrence->>'every')::int between 1 and 52)
  or (recurrence->>'kind' = 'monthly')
  or (recurrence->>'kind' = 'per_week' and (recurrence->>'times')::int between 1 and 7)
);

create table if not exists public.task_completions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  task_id      uuid not null references public.tasks (id) on delete cascade,
  day          date not null,                       -- the day this counts toward
  completed_at timestamptz not null default now(),  -- when it was ticked
  unique (task_id, day)
);

create index if not exists task_completions_user_day_idx on public.task_completions (user_id, day);

-- Row level security: users only see and touch their own completions, on their own tasks.
alter table public.task_completions enable row level security;

drop policy if exists "Users read own completions"   on public.task_completions;
drop policy if exists "Users insert own completions" on public.task_completions;
drop policy if exists "Users update own completions" on public.task_completions;
drop policy if exists "Users delete own completions" on public.task_completions;

create policy "Users read own completions" on public.task_completions
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own completions" on public.task_completions
  for insert to authenticated with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.tasks t where t.id = task_id and t.user_id = (select auth.uid()))
  );
create policy "Users update own completions" on public.task_completions
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own completions" on public.task_completions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- This project doesn't auto-grant new tables.
grant select, insert, update, delete on public.task_completions to authenticated;
