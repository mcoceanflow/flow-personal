-- Flow: recommendations from the people in your life.
--
-- `recommendations` is one thing someone told you to try: a movie, a show, a book, music, a podcast,
-- a game (`kind`; the list lives in the app, src/lib/recs.ts, so a new kind needs no migration).
-- finished_on is the day you finished it (null = still to try).
-- `recommendation_mentions` is each time someone recommended it, with the day. The same person can
-- appear more than once ("Sam told me twice"), and the count of mentions is how strongly your
-- people recommend it.

create table if not exists public.recommendations (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind         text not null check (char_length(kind) between 1 and 40),
  title        text not null check (char_length(title) between 1 and 300),
  notes        text check (notes is null or char_length(notes) <= 5000),
  finished_on  date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists recommendations_user_idx on public.recommendations (user_id);

drop trigger if exists recommendations_set_updated_at on public.recommendations;
create trigger recommendations_set_updated_at
  before update on public.recommendations
  for each row execute function public.set_updated_at();

create table if not exists public.recommendation_mentions (
  id                 uuid primary key default gen_random_uuid(),
  recommendation_id  uuid not null references public.recommendations (id) on delete cascade,
  person_id          uuid not null references public.people (id) on delete cascade,
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recommended_on     date not null default current_date,
  created_at         timestamptz not null default now()
);

create index if not exists recommendation_mentions_rec_idx on public.recommendation_mentions (recommendation_id);
create index if not exists recommendation_mentions_person_idx on public.recommendation_mentions (person_id);
create index if not exists recommendation_mentions_user_idx on public.recommendation_mentions (user_id);

-- Lookup for the mentions policies, without re-running the recommendations policies (see 0007).
create or replace function public.is_own_recommendation(rec uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.recommendations r where r.id = rec and r.user_id = (select auth.uid()));
$$;

revoke all on function public.is_own_recommendation(uuid) from public;
grant execute on function public.is_own_recommendation(uuid) to authenticated;

alter table public.recommendations enable row level security;
alter table public.recommendation_mentions enable row level security;

drop policy if exists "Users read own recommendations"   on public.recommendations;
drop policy if exists "Users insert own recommendations" on public.recommendations;
drop policy if exists "Users update own recommendations" on public.recommendations;
drop policy if exists "Users delete own recommendations" on public.recommendations;

create policy "Users read own recommendations"   on public.recommendations for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users insert own recommendations" on public.recommendations for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users update own recommendations" on public.recommendations for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Users delete own recommendations" on public.recommendations for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users read own recommendation mentions"   on public.recommendation_mentions;
drop policy if exists "Users insert own recommendation mentions" on public.recommendation_mentions;
drop policy if exists "Users update own recommendation mentions" on public.recommendation_mentions;
drop policy if exists "Users delete own recommendation mentions" on public.recommendation_mentions;

create policy "Users read own recommendation mentions" on public.recommendation_mentions
  for select to authenticated using ((select auth.uid()) = user_id);
-- Both the recommendation and the person must be yours.
create policy "Users insert own recommendation mentions" on public.recommendation_mentions
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and public.is_own_recommendation(recommendation_id)
    and public.is_own_person(person_id)
  );
-- Only the day can change (the app doesn't move a mention to another person or recommendation).
create policy "Users update own recommendation mentions" on public.recommendation_mentions
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and public.is_own_recommendation(recommendation_id)
    and public.is_own_person(person_id)
  );
create policy "Users delete own recommendation mentions" on public.recommendation_mentions
  for delete to authenticated using ((select auth.uid()) = user_id);

-- This project doesn't auto-grant new tables.
grant select, insert, update, delete on public.recommendations to authenticated;
grant select, insert, update, delete on public.recommendation_mentions to authenticated;
