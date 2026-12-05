/// <reference types="node" />
import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { backdatedCompletion, dayFromToday, dayOf, daysFromToday, formatDay, nextWeek, today, tomorrow } from '../../src/lib/dates';
import { freezeAt } from './helpers';

describe('days and the day rollover (Settings > New day starts at)', () => {
  let unfreeze = () => {};
  afterEach(() => unfreeze());

  it('uses the calendar day when the day starts at midnight', () => {
    unfreeze = freezeAt('2026-12-03T02:00:00', 0);
    assert.equal(today(), '2026-12-03');
    assert.equal(tomorrow(), '2026-12-04');
  });

  it('keeps showing the previous day until the rollover hour (2 AM with a 4 AM start)', () => {
    unfreeze = freezeAt('2026-12-03T02:00:00', 4);
    assert.equal(today(), '2026-12-02');
    assert.equal(formatDay('2026-12-02'), 'Today');
    assert.equal(formatDay('2026-12-01'), 'Yesterday');
  });

  it('moves to the new day at the rollover hour', () => {
    unfreeze = freezeAt('2026-12-03T04:00:00', 4);
    assert.equal(today(), '2026-12-03');
  });

  it('counts a tick at 1:30 AM toward the previous day with a 4 AM start', () => {
    unfreeze = freezeAt('2026-12-03T12:00:00', 4);
    assert.equal(dayOf(new Date('2026-12-03T01:30:00').toISOString()), '2026-12-02');
    assert.equal(dayOf(new Date('2026-12-03T05:00:00').toISOString()), '2026-12-03');
  });

  it('steps back and forward a day from the logical today (the ‹ › arrows)', () => {
    unfreeze = freezeAt('2026-12-02T12:00:00');
    assert.equal(dayFromToday(-1), '2026-12-01');
    assert.equal(dayFromToday(1), '2026-12-03');
    assert.equal(dayFromToday(-3), '2026-11-29');
  });

  it('backdates a catch-up tick late on the earlier day, keeping the order ticks were made in', () => {
    unfreeze = freezeAt('2026-12-03T09:15:20');
    const first = backdatedCompletion('2026-12-02');
    assert.equal(dayOf(first), '2026-12-02');
    mock.timers.tick(5000);
    const second = backdatedCompletion('2026-12-02');
    assert.ok(second > first, 'a later catch-up tick sorts after an earlier one');
  });

  it('finds next week as the coming Sunday', () => {
    unfreeze = freezeAt('2026-12-02T12:00:00'); // Wednesday
    assert.equal(nextWeek(), '2026-12-06');
  });

  it('next week from a Saturday is tomorrow; from a Sunday, a week ahead', () => {
    unfreeze = freezeAt('2026-12-05T12:00:00'); // Saturday
    assert.equal(nextWeek(), '2026-12-06');
    unfreeze();
    unfreeze = freezeAt('2026-12-06T12:00:00'); // Sunday
    assert.equal(nextWeek(), '2026-12-13');
  });

  it('counts days from today, including across a daylight saving change', () => {
    assert.equal(daysFromToday(today()), 0);
    assert.equal(daysFromToday(dayFromToday(-400)), -400);
    assert.equal(daysFromToday(dayFromToday(150)), 150);
  });
});

