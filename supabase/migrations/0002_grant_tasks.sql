-- Newer Supabase projects don't automatically expose new tables to the app's roles.
-- Signed-in users get table access here; row level security (0001) still limits
-- each user to their own rows. Anonymous (signed-out) users get no access.
grant select, insert, update, delete on table public.tasks to authenticated;
