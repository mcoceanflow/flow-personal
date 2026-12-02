-- Flow: fix "infinite recursion detected in policy for relation tasks" (from 0006).
--
-- 0006's insert/update policies on tasks looked up the parent in tasks itself, which runs the
-- tasks policies again, forever. A security definer function does that lookup without re-running
-- the policies, so the check that a step's parent is the user's own task still holds.

create or replace function public.is_own_task(task uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.tasks t where t.id = task and t.user_id = (select auth.uid()));
$$;

revoke all on function public.is_own_task(uuid) from public;
grant execute on function public.is_own_task(uuid) to authenticated;

drop policy if exists "Users insert own tasks" on public.tasks;
drop policy if exists "Users update own tasks" on public.tasks;

create policy "Users insert own tasks" on public.tasks for insert to authenticated with check (
  (select auth.uid()) = user_id and (parent_id is null or public.is_own_task(parent_id))
);
create policy "Users update own tasks" on public.tasks for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (parent_id is null or public.is_own_task(parent_id)));
