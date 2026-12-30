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

/** Runs a write that the rules must refuse; if it slips through, undoes it and fails. */
async function mustRefuse(write, undo) {
  const r = await write();
  if (!r.error && (r.data?.length ?? 1) > 0) {
    if (undo) await undo(r.data);
    throw new Error('the database accepted it');
  }
}
const nobody = '00000000-0000-0000-0000-000000000000'; // an id that isn't the test account's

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

await check("cannot tick off a task that is not its own", async () => {
  await mustRefuse(
    () => supabase.from('task_completions').insert({ task_id: nobody, day: today }).select(),
    (rows) => supabase.from('task_completions').delete().in('id', rows.map((r) => r.id)),
  );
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

await check('cannot add a changed week to an event that is not its own', async () => {
  await mustRefuse(
    () => supabase.from('event_exceptions').insert({ event_id: nobody, original_date: today, cancelled: true }).select(),
    (rows) => supabase.from('event_exceptions').delete().in('id', rows.map((r) => r.id)),
  );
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

// People at events (migration 0010)
let dinner;
let people;
await check('adds several people to one event', async () => {
  dinner = must(await supabase.from('events').insert({ title: '__check dinner', start_date: today }).select().single());
  people = must(
    await supabase
      .from('people')
      .insert([{ name: '__check Sam', contact_id: '__check-contact' }, { name: '__check Alex' }])
      .select(),
  );
  must(await supabase.from('event_people').insert(people.map((p) => ({ event_id: dinner.id, person_id: p.id }))));
  const links = must(await supabase.from('event_people').select('person_id').eq('event_id', dinner.id));
  assert(links.length === 2, `expected 2 people, found ${links.length}`);
});

await check('cannot link a person to an event that is not its own', async () => {
  const r = await supabase
    .from('event_people')
    .insert({ event_id: '00000000-0000-0000-0000-000000000000', person_id: people[0].id })
    .select();
  if (!r.error) throw new Error('the database accepted it');
});

await check('one Flow person per phone contact', async () => {
  const r = await supabase.from('people').insert({ name: '__check Sam again', contact_id: '__check-contact' }).select();
  if (!r.error) {
    for (const row of r.data ?? []) must(await supabase.from('people').delete().eq('id', row.id));
    throw new Error('the database accepted a second person for the same contact');
  }
});

await check('cleans up people (deleting the event keeps the people, removes the links)', async () => {
  must(await supabase.from('events').delete().eq('id', dinner.id));
  const links = must(await supabase.from('event_people').select('person_id').eq('event_id', dinner.id));
  assert(links.length === 0, `${links.length} links left behind`);
  must(await supabase.from('people').delete().in('id', people.map((p) => p.id)));
});

// Places (migration 0011)
let venue;
let show;
await check('adds a place and an event there, and renames the place', async () => {
  venue = must(await supabase.from('places').insert({ name: '__check Fox' }).select().single());
  show = must(
    await supabase
      .from('events')
      .insert({ title: '__check show', start_date: today, location: venue.name, place_id: venue.id })
      .select()
      .single(),
  );
  must(await supabase.from('places').update({ name: '__check Fox Theatre' }).eq('id', venue.id));
  must(await supabase.from('events').update({ location: '__check Fox Theatre' }).eq('place_id', venue.id));
  const here = must(await supabase.from('events').select('id, location').eq('place_id', venue.id));
  assert(here.length === 1 && here[0].location === '__check Fox Theatre', JSON.stringify(here));
});

await check('cannot put an event at a place that is not its own', async () => {
  const r = await supabase
    .from('events')
    .insert({ title: '__check nowhere', start_date: today, place_id: '00000000-0000-0000-0000-000000000000' })
    .select();
  if (!r.error) {
    for (const row of r.data ?? []) must(await supabase.from('events').delete().eq('id', row.id));
    throw new Error('the database accepted it');
  }
});

await check('cannot move an event to a place that is not its own', async () => {
  const r = await supabase.from('events').update({ place_id: nobody }).eq('id', show.id).select();
  const now = must(await supabase.from('events').select('place_id').eq('id', show.id));
  if (now[0]?.place_id !== venue.id) {
    must(await supabase.from('events').update({ place_id: venue.id }).eq('id', show.id));
    throw new Error('the database accepted it');
  }
  assert(r.error || (r.data ?? []).length === 0, 'update reported success');
});

await check('a changed week can be at its own place, but not at someone else\'s', async () => {
  const week = must(
    await supabase
      .from('event_exceptions')
      .insert({ event_id: show.id, original_date: today, date: today, title: '__check show', place_id: venue.id })
      .select()
      .single(),
  );
  try {
    await mustRefuse(() => supabase.from('event_exceptions').update({ place_id: nobody }).eq('id', week.id).select());
    await mustRefuse(
      () =>
        supabase
          .from('event_exceptions')
          .insert({ event_id: show.id, original_date: '2099-01-01', date: '2099-01-01', title: '__check x', place_id: nobody })
          .select(),
      (rows) => supabase.from('event_exceptions').delete().in('id', rows.map((r) => r.id)),
    );
  } finally {
    must(await supabase.from('event_exceptions').delete().eq('id', week.id));
  }
});

await check('cleans up places (deleting a place keeps its events)', async () => {
  must(await supabase.from('places').delete().eq('id', venue.id));
  const kept = must(await supabase.from('events').select('id, place_id').eq('id', show.id));
  assert(kept.length === 1 && kept[0].place_id === null, JSON.stringify(kept));
  must(await supabase.from('events').delete().eq('id', show.id));
});


// Events lasting several days (migration 0012)
await check('saves a trip over several days, a red-eye ending the next morning, and a longer changed week', async () => {
  const later = (n) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
  const made = [];
  try {
    made.push(must(await supabase.from('events').insert({ title: '__check trip', start_date: today, end_date: later(8) }).select().single()));
    made.push(
      must(
        await supabase
          .from('events')
          .insert({ title: '__check red-eye', start_date: today, end_date: later(1), start_time: '22:00', end_time: '06:00' })
          .select()
          .single(),
      ),
    );
    const cabin = must(
      await supabase
        .from('events')
        .insert({ title: '__check cabin', start_date: today, end_date: later(2), recurrence: { kind: 'weekly', every: 2 } })
        .select()
        .single(),
    );
    made.push(cabin);
    must(
      await supabase
        .from('event_exceptions')
        .insert({ event_id: cabin.id, original_date: later(14), date: later(14), end_date: later(18), title: '__check cabin' }),
    );
  } finally {
    for (const e of made) must(await supabase.from('events').delete().eq('id', e.id));
  }
});

await check('rejects a trip that ends before it starts', async () => {
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  await mustRefuse(
    () => supabase.from('events').insert({ title: '__check bad', start_date: today, end_date: yesterday }).select(),
    (rows) => supabase.from('events').delete().in('id', rows.map((r) => r.id)),
  );
});

await check('adds a recommendation, two from one person and one from another, then finishes it', async () => {
  const rec = must(await supabase.from('recommendations').insert({ kind: 'tv', title: '__check The Bear' }).select().single());
  const [sam, alex] = must(await supabase.from('people').insert([{ name: '__check Sam' }, { name: '__check Alex' }]).select());
  try {
    must(
      await supabase.from('recommendation_mentions').insert([
        { recommendation_id: rec.id, person_id: sam.id, recommended_on: '2026-11-02' },
      ]),
    );
    // Separate insert: in one batch, a column given on any row is sent as null for the rest, skipping the default.
    must(
      await supabase.from('recommendation_mentions').insert([
        { recommendation_id: rec.id, person_id: sam.id },
        { recommendation_id: rec.id, person_id: alex.id },
      ]),
    );
    const rows = must(await supabase.from('recommendation_mentions').select('person_id, recommended_on').eq('recommendation_id', rec.id));
    assert(rows.length === 3, `expected 3 mentions, found ${rows.length}`);
    assert(rows.filter((r) => r.recommended_on === today).length === 2, 'mentions without a day should default to today');
    must(await supabase.from('recommendations').update({ finished_on: today, notes: 'Loved it' }).eq('id', rec.id));
    await mustRefuse(
      () => supabase.from('recommendation_mentions').insert({ recommendation_id: rec.id, person_id: sam.id, user_id: nobody }).select(),
      (r) => supabase.from('recommendation_mentions').delete().in('id', r.map((x) => x.id)),
    );
    await mustRefuse(
      () => supabase.from('recommendation_mentions').insert({ recommendation_id: nobody, person_id: sam.id }).select(),
      (r) => supabase.from('recommendation_mentions').delete().in('id', r.map((x) => x.id)),
    );
    await mustRefuse(
      () => supabase.from('recommendation_mentions').insert({ recommendation_id: rec.id, person_id: nobody }).select(),
      (r) => supabase.from('recommendation_mentions').delete().in('id', r.map((x) => x.id)),
    );
  } finally {
    // Deleting the recommendation removes its mentions; the people stay.
    must(await supabase.from('recommendations').delete().eq('id', rec.id));
    const left = must(await supabase.from('recommendation_mentions').select('id').eq('recommendation_id', rec.id));
    assert(left.length === 0, 'mentions left behind after deleting the recommendation');
    must(await supabase.from('people').delete().in('id', [sam.id, alex.id]));
  }
});

await check('cannot change a recommendation that is not its own', async () => {
  const r = await supabase.from('recommendations').update({ title: '__check hacked' }).eq('user_id', nobody).select();
  assert(!r.error ? r.data.length === 0 : true, 'updated someone else\'s recommendation');
  await mustRefuse(
    () => supabase.from('recommendations').insert({ kind: 'tv', title: '__check theirs', user_id: nobody }).select(),
    (rows) => supabase.from('recommendations').delete().in('id', rows.map((x) => x.id)),
  );
});

// Signed out: nobody without an account sees or adds anything.
const visitor = createClient(env('EXPO_PUBLIC_SUPABASE_URL'), env('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
  auth: { persistSession: false },
});
await check('signed out: every table reads as empty and refuses writes', async () => {
  const tables = ['tasks', 'task_completions', 'events', 'event_exceptions', 'people', 'event_people', 'places',
    'recommendations', 'recommendation_mentions'];
  for (const t of tables) {
    const r = await visitor.from(t).select('*').limit(1);
    assert(r.error || r.data.length === 0, `${t}: a signed-out visitor could read rows`);
  }
  await mustRefuse(
    () => visitor.from('tasks').insert({ title: '__check visitor', user_id: me }).select(),
    () => supabase.from('tasks').delete().eq('title', '__check visitor'),
  );
});

console.log(failures.length ? `\n${failures.length} failed` : '\nAll database checks passed');
process.exit(failures.length ? 1 : 0);
