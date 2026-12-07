/// <reference types="node" />
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildDay, type Section } from '../../src/lib/dayView';
import { freezeAt, local, task, tick } from './helpers';

/** Titles (and meta lines) per section, e.g. { day: ['Alpha', 'Guitar [↻ 2 of 5 this week]'] }. */
function view(sections: Section[], withMeta = false) {
  return Object.fromEntries(
    sections.map((s) => [s.key, s.data.map((e) => (withMeta && e.meta ? `${e.task.title} [${e.meta}]` : e.task.title))]),
  );
}

// "Today" is Wednesday 2026-12-02 throughout.
let unfreeze = () => {};
beforeEach(() => (unfreeze = freezeAt('2026-12-02T12:00:00')));
afterEach(() => unfreeze());

describe('one day at a time', () => {
  it('shows only that day: today, overdue rolled forward, Someday, Done; never upcoming days', () => {
    const tasks = [
      task('Today task', { due_date: '2026-12-02' }),
      task('Late task', { due_date: '2026-11-30' }),
      task('Future task', { due_date: '2026-12-05' }),
      task('Someday task'),
      task('Done today', { due_date: '2026-12-02', completed_at: local('2026-12-02T10:00') }),
    ];
    assert.deepEqual(view(buildDay(tasks, [], '2026-12-02', false)), {
      day: ['Late task', 'Today task'],
      someday: ['Someday task'],
      done: ['Done today'],
    });
  });

  it('marks a rolled-forward task in orange with its date', () => {
    const [late] = buildDay([task('Late', { due_date: '2026-11-30' })], [], '2026-12-02', false)[0].data;
    assert.equal(late.metaTone, 'overdue');
    assert.equal(late.meta, 'Nov 30');
  });

  it('does not repeat the date under tasks due on the day being viewed', () => {
    const [t] = buildDay([task('T', { due_date: '2026-12-02' })], [], '2026-12-02', false)[0].data;
    assert.equal(t.meta, null);
  });

  it('an earlier day shows what was still open then and what got done that day', () => {
    const tasks = [
      task('Open then', { due_date: '2026-11-30' }),
      task('Due today', { due_date: '2026-12-02' }),
      task('Done that day', { due_date: '2026-12-01', completed_at: local('2026-12-01T12:00') }),
    ];
    assert.deepEqual(view(buildDay(tasks, [], '2026-12-01', false)), { day: ['Open then'], done: ['Done that day'] });
  });

  it('a later day shows only what is due that day', () => {
    const tasks = [task('Then', { due_date: '2026-12-05' }), task('Today', { due_date: '2026-12-02' })];
    assert.deepEqual(view(buildDay(tasks, [], '2026-12-05', false)), { day: ['Then'] });
  });

  it('Flow mode shows only today’s unfinished tasks', () => {
    const tasks = [
      task('Open', { due_date: '2026-12-02' }),
      task('Someday'),
      task('Done', { due_date: '2026-12-02', completed_at: local('2026-12-02T10:00') }),
    ];
    const sections = buildDay(tasks, [], '2026-12-02', true);
    assert.deepEqual(view(sections), { day: ['Open'] });
    assert.match(sections[0].empty ?? '', /All done/);
  });

  it('orders the list by date, then by your own order (position)', () => {
    const tasks = [
      task('C', { due_date: '2026-12-02', position: 3 }),
      task('A', { due_date: '2026-12-02', position: 1 }),
      task('Late', { due_date: '2026-12-01', position: 9 }),
      task('B', { due_date: '2026-12-02', position: 2 }),
    ];
    assert.deepEqual(view(buildDay(tasks, [], '2026-12-02', false)).day, ['Late', 'A', 'B', 'C']);
  });

  it('lists Done newest first', () => {
    const tasks = [
      task('Morning', { due_date: '2026-12-02', completed_at: local('2026-12-02T07:00') }),
      task('Evening', { due_date: '2026-12-02', completed_at: local('2026-12-02T18:00') }),
      task('Noon', { due_date: '2026-12-02', completed_at: local('2026-12-02T12:00') }),
    ];
    assert.deepEqual(view(buildDay(tasks, [], '2026-12-02', false)).done, ['Evening', 'Noon', 'Morning']);
  });

  it('puts an unticked task back in its own place (order is by position, not when it was ticked)', () => {
    const tasks = [
      task('A', { due_date: '2026-12-02', position: 1 }),
      task('B', { due_date: '2026-12-02', position: 2, completed_at: null }),
      task('C', { due_date: '2026-12-02', position: 3 }),
    ];
    assert.deepEqual(view(buildDay(tasks, [], '2026-12-02', false)).day, ['A', 'B', 'C']);
  });
});

describe('repeating tasks', () => {
  const guitar = task('Guitar', { due_date: '2026-11-01', recurrence: { kind: 'per_week', times: 5 } });
  const exercise = task('Exercise', { due_date: '2026-11-01', recurrence: { kind: 'per_week', times: 2 } });
  const laundry = task('Laundry', { due_date: '2026-11-29', recurrence: { kind: 'weekly', every: 1 } }); // Sundays
  const rent = task('Rent', { due_date: '2026-11-01', recurrence: { kind: 'monthly' } });
  const trash = task('Trash', { due_date: '2026-11-25', recurrence: { kind: 'weekly', every: 1 } }); // Wednesdays
  const teeth = task('Teeth', { due_date: '2026-11-01', recurrence: { kind: 'daily' } });
  const ticks = [
    tick('Guitar', '2026-11-30'),
    tick('Guitar', '2026-12-01'),
    tick('Exercise', '2026-11-30'),
    tick('Exercise', '2026-12-01'),
    tick('Rent', '2026-12-01'),
  ];

  it('days-a-week goals show with progress until the week’s goal is met', () => {
    const v = view(buildDay([guitar, exercise], ticks, '2026-12-02', false), true);
    assert.deepEqual(v.day, ['Guitar [↻ 2 of 5 this week]']); // Exercise hit 2 of 2 and is hidden
  });

  it('ticking a days-a-week goal moves it to Done and counts it', () => {
    const v = view(buildDay([guitar], [...ticks, tick('Guitar', '2026-12-02')], '2026-12-02', false), true);
    assert.deepEqual(v, { day: [], done: ['Guitar [↻ 3 of 5 this week]'] });
  });

  it('weekly: shows on its day; a missed one stays (orange) until done or the next comes', () => {
    const sections = buildDay([laundry, trash], [], '2026-12-02', false);
    assert.deepEqual(view(sections, true).day, ['Laundry [Nov 29  ·  ↻ Weekly]', 'Trash [↻ Weekly]']);
    assert.equal(sections[0].data[0].metaTone, 'overdue');
    assert.deepEqual(view(buildDay([laundry, trash], [], '2026-12-03', false)).day, [], 'not on Thursday');
  });

  it('monthly: gone once this month’s is done', () => {
    assert.deepEqual(view(buildDay([rent], ticks, '2026-12-02', false)).day, []);
    assert.deepEqual(view(buildDay([rent], ticks, '2026-12-01', false)).done, ['Rent']);
  });

  it('every day: shows daily as "Daily", no weekly count, and a missed day doesn’t carry over', () => {
    assert.deepEqual(view(buildDay([teeth], [], '2026-12-02', false), true), { day: ['Teeth [↻ Daily]'] });
    const done = view(buildDay([teeth], [tick('Teeth', '2026-12-02')], '2026-12-02', false));
    assert.deepEqual(done, { day: [], done: ['Teeth'] });
  });

  it('ticking a repeating task on an earlier day counts for that day', () => {
    const v = view(buildDay([teeth], [tick('Teeth', '2026-12-01')], '2026-12-01', false));
    assert.deepEqual(v.done, ['Teeth']);
    assert.deepEqual(view(buildDay([teeth], [tick('Teeth', '2026-12-01')], '2026-12-02', false)).day, ['Teeth']);
  });

  it('stop repeating: gone from that day on, but past ticks are kept', () => {
    const stopped = { ...teeth, ended_on: '2026-12-02' };
    const history = [tick('Teeth', '2026-11-30'), tick('Teeth', '2026-12-01')];
    assert.deepEqual(view(buildDay([stopped], history, '2026-12-02', false)).day, [], 'hidden today');
    assert.deepEqual(view(buildDay([stopped], history, '2026-12-03', false)).day, [], 'hidden after');
    assert.deepEqual(view(buildDay([stopped], history, '2026-12-01', false)).done, ['Teeth'], 'history kept');
    const tickedToday = [...history, tick('Teeth', '2026-12-02')];
    assert.deepEqual(view(buildDay([stopped], tickedToday, '2026-12-02', false)).done, ['Teeth'], 'today’s tick stays');
  });
});

describe('steps (subtasks)', () => {
  const parent = task('Practice guitar', { due_date: '2026-12-02' });
  const scales = task('Scales', { parent_id: 'Practice guitar', position: 1 });
  const equinox = task('Equinox', { parent_id: 'Practice guitar', position: 2 });

  it('only the parent shows on the day list, carrying its steps in order', () => {
    const sections = buildDay([equinox, parent, scales], [], '2026-12-02', false);
    assert.deepEqual(view(sections).day, ['Practice guitar']);
    assert.deepEqual(
      sections[0].data[0].subtasks.map((s) => s.task.title),
      ['Scales', 'Equinox'],
    );
  });

  it('steps of a one-off parent stay ticked', () => {
    const done = { ...scales, completed_at: local('2026-12-01T10:00') };
    const [entry] = buildDay([parent, done, equinox], [], '2026-12-02', false)[0].data;
    assert.deepEqual(entry.subtasks.map((s) => s.done), [true, false]);
  });

  it('steps of a repeating parent reset each day', () => {
    const daily = { ...parent, due_date: '2026-11-01', recurrence: { kind: 'daily' } as const };
    const ticks = [tick('Scales', '2026-12-01')];
    const yesterday = buildDay([daily, scales, equinox], ticks, '2026-12-01', false);
    const today = buildDay([daily, scales, equinox], ticks, '2026-12-02', false);
    assert.equal(yesterday[0].data[0].subtasks[0].done, true);
    assert.equal(today[0].data[0].subtasks[0].done, false);
  });
});

describe('traveling', () => {
  it('a repeating task ticked late at home still counts for that day in another time zone', () => {
    const home = process.env.TZ;
    const water = task('Water plants', { due_date: '2026-11-01', recurrence: { kind: 'daily' } });
    const late = tick('Water plants', '2026-12-01', local('2026-12-01T23:30'));
    try {
      process.env.TZ = 'America/New_York'; // 2:30 AM on Dec 2 there
      assert.deepEqual(view(buildDay([water], [late], '2026-12-01', false)).done, ['Water plants']);
      assert.deepEqual(view(buildDay([water], [late], '2026-12-02', false)).day, ['Water plants']);
    } finally {
      process.env.TZ = home;
    }
  });
});
