// Database rule checks, signed in as the test account (tester@example.com). They exercise the
// real Supabase project the way the app does, so a broken access rule (like the "infinite
// recursion" policy of Dec 2) fails here instead of on the owner's phone. Everything this
// creates is removed at the end; row level security keeps it to the test account's own rows.
//
// Needs: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, TEST_USER_EMAIL, TEST_USER_PASSWORD.
import { createClient } from '@supabase/supabase-js';

const env = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}`);
  return v;
};
const supabase = createClient(env('EXPO_PUBLIC_SUPABASE_URL'), env('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
  auth: { persistSession: false },
});

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}: ${e.message ?? e}`);
    failures.push(name);
  }
}
const must = (result) => {
  if (result.error) throw new Error(result.error.message);
  return result.data;
};
const assert = (ok, message) => {
  if (!ok) throw new Error(message);
};

const { data: auth, error } = await supabase.auth.signInWithPassword({
  email: env('TEST_USER_EMAIL'),
  password: env('TEST_USER_PASSWORD'),
});
if (error) throw error;
const me = auth.user.id;
const today = new Date().toISOString().slice(0, 10);
const created = [];

await check('reads only its own tasks', async () => {
  const rows = must(await supabase.from('tasks').select('id, user_id'));
  assert(rows.every((r) => r.user_id === me), 'saw a task belonging to someone else');
});

let parent;
await check('adds a task (with a position and a repeat setting)', async () => {
  parent = must(
    await supabase
      .from('tasks')
      .insert({ title: '__check parent', due_date: today, recurrence: { kind: 'daily' } })
      .select()
      .single(),
  );
  created.push(parent.id);
  assert(typeof parent.position === 'number', 'no default position');
});

await check('adds a step under its own task', async () => {
  const step = must(
    await supabase.from('tasks').insert({ title: '__check step', parent_id: parent.id }).select().single(),
  );
  created.push(step.id);
});

await check('edits a task (reorder, rename, stop repeating, resume)', async () => {
  must(await supabase.from('tasks').update({ position: 0.5, title: '__check parent 2' }).eq('id', parent.id));
  must(await supabase.from('tasks').update({ ended_on: today }).eq('id', parent.id));
  must(await supabase.from('tasks').update({ ended_on: null }).eq('id', parent.id));
});

await check('cannot attach a step to a task that is not its own', async () => {
  const r = await supabase
    .from('tasks')
    .insert({ title: '__check orphan', parent_id: '00000000-0000-0000-0000-000000000000' })
    .select();
  if (!r.error) {
    for (const row of r.data ?? []) created.push(row.id);
    throw new Error('the database accepted it');
  }
});

await check('rejects an unknown repeat setting', async () => {
  const r = await supabase.from('tasks').insert({ title: '__check bad', recurrence: { kind: 'hourly' } }).select();
  if (!r.error) {
    for (const row of r.data ?? []) created.push(row.id);
    throw new Error('the database accepted it');
  }
});

await check('ticks a repeating task off for a day, and unticks it', async () => {
  must(await supabase.from('task_completions').insert({ task_id: parent.id, day: today }));
  const ticks = must(await supabase.from('task_completions').select('id').eq('task_id', parent.id));
  assert(ticks.length === 1, `expected 1 tick, found ${ticks.length}`);
  must(await supabase.from('task_completions').delete().eq('task_id', parent.id).eq('day', today));
});

await check('cleans up (deleting a parent removes its steps)', async () => {
  must(await supabase.from('tasks').delete().in('id', created));
  const left = must(await supabase.from('tasks').select('id').like('title', '__check%'));
  assert(left.length === 0, `${left.length} test rows left behind`);
});

// Calendar events (migration 0009)
let ev;
await check('adds a repeating event with a time and location', async () => {
  ev = must(
    await supabase
      .from('events')
      .insert({
        title: '__check training',
        start_date: today,
        start_time: '18:00',
        end_time: '19:00',
        location: 'Gym',
        recurrence: { kind: 'weekly', every: 1 },
      })
      .select()
      .single(),
  );
});

await check('moves one week and cancels another (upsert by day), then edits and ends the series', async () => {
  const week = (n) => new Date(Date.parse(today) + n * 7 * 86_400_000).toISOString().slice(0, 10);
  const moved = { event_id: ev.id, original_date: week(1), date: week(1), start_time: '19:00', title: '__check training' };
  must(await supabase.from('event_exceptions').upsert(moved, { onConflict: 'event_id,original_date' }));
  must(await supabase.from('event_exceptions').upsert({ ...moved, start_time: '20:00' }, { onConflict: 'event_id,original_date' }));
  must(await supabase.from('event_exceptions').insert({ event_id: ev.id, original_date: week(2), cancelled: true }));
  const rows = must(await supabase.from('event_exceptions').select('id').eq('event_id', ev.id));
  assert(rows.length === 2, `expected 2 changed weeks, found ${rows.length}`);
  must(await supabase.from('events').update({ title: '__check training 2', ended_on: week(3) }).eq('id', ev.id));
});

await check('cannot change an event that is not its own', async () => {
  const r = await supabase
    .from('event_exceptions')
    .insert({ event_id: '00000000-0000-0000-0000-000000000000', original_date: today, cancelled: true })
    .select();
  if (!r.error) throw new Error('the database accepted it');
});

await check('rejects an end time before the start', async () => {
  const r = await supabase
    .from('events')
    .insert({ title: '__check bad', start_date: today, start_time: '18:00', end_time: '17:00' })
    .select();
  if (!r.error) {
    for (const row of r.data ?? []) must(await supabase.from('events').delete().eq('id', row.id));
    throw new Error('the database accepted it');
  }
});

await check('cleans up events (deleting an event removes its changed weeks)', async () => {
  must(await supabase.from('events').delete().eq('id', ev.id));
  const left = must(await supabase.from('event_exceptions').select('id').eq('event_id', ev.id));
  assert(left.length === 0, `${left.length} changed weeks left behind`);
});

console.log(failures.length ? `\n${failures.length} failed` : '\nAll database checks passed');
process.exit(failures.length ? 1 : 0);
