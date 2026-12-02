-- Flow: subtasks. A task with a parent_id is a subtask of that task. Subtasks take the
-- parent's date and repeat setting (their own due_date/recurrence stay null), never show on
-- their own in the day list, and are deleted with their parent.
--
-- Ticking off subtasks: for a one-off parent, a subtask's completed_at is set; for a
-- repeating parent, a task_completions row is added for that day, so subtasks reset each
-- time the parent comes round. The app completes the parent once every subtask is done.

alter table public.tasks
  add column if not exists parent_id uuid references public.tasks (id) on delete cascade;

create index if not exists tasks_parent_idx on public.tasks (parent_id);

-- A subtask's parent must be the same user's task.
drop policy if exists "Users insert own tasks" on public.tasks;
drop policy if exists "Users update own tasks" on public.tasks;

create policy "Users insert own tasks" on public.tasks for insert to authenticated with check (
  (select auth.uid()) = user_id
  and (parent_id is null
       or exists (select 1 from public.tasks p where p.id = parent_id and p.user_id = (select auth.uid())))
);
create policy "Users update own tasks" on public.tasks for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (parent_id is null
         or exists (select 1 from public.tasks p where p.id = parent_id and p.user_id = (select auth.uid())))
  );
