-- Flow: add "every day" as a repeat option: {"kind": "daily"}.
-- Unlike "7 days a week", it shows no weekly count and a missed day doesn't carry over.

alter table public.tasks drop constraint if exists tasks_recurrence_shape;
alter table public.tasks add constraint tasks_recurrence_shape check (
  recurrence is null
  or (recurrence->>'kind' = 'daily')
  or (recurrence->>'kind' = 'weekly'   and (recurrence->>'every')::int between 1 and 52)
  or (recurrence->>'kind' = 'monthly')
  or (recurrence->>'kind' = 'per_week' and (recurrence->>'times')::int between 1 and 7)
);
