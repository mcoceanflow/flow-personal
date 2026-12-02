-- Flow: tasks table
-- Run this once in the Supabase dashboard (SQL Editor -> New query -> paste -> Run).

create table if not exists public.tasks (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 500),
  notes        text,
  due_date     date,                       -- calendar day, no time (null = someday)
  completed_at timestamptz,                -- null = open
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists tasks_user_open_idx on public.tasks (user_id, completed_at, due_date);

-- Keep updated_at fresh on every edit.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- Row level security: every user can only ever see and touch their own tasks.
alter table public.tasks enable row level security;

drop policy if exists "Users read own tasks"   on public.tasks;
drop policy if exists "Users insert own tasks" on public.tasks;
drop policy if exists "Users update own tasks" on public.tasks;
drop policy if exists "Users delete own tasks" on public.tasks;

create policy "Users read own tasks"   on public.tasks for select to authenticated using ((select auth.uid()) = user_id);
create policy "Users insert own tasks" on public.tasks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Users update own tasks" on public.tasks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own tasks" on public.tasks for delete to authenticated using ((select auth.uid()) = user_id);
