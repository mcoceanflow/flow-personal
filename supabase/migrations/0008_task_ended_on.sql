-- Flow: "Stop repeating". A repeating task with ended_on set no longer shows from that day on,
-- but keeps its task_completions history (for stats). Clearing it resumes the task.
-- Deleting a task still removes its history (task_completions cascade).

alter table public.tasks add column if not exists ended_on date;
