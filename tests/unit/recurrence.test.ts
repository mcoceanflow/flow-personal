/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { describeRecurrence, occurrenceOnOrBefore, weekStart } from '../../src/lib/recurrence';

describe('repeat schedules', () => {
  it('starts weeks on Sunday', () => {
    assert.equal(weekStart('2026-12-02'), '2026-11-29'); // Wed
    assert.equal(weekStart('2026-12-05'), '2026-11-29'); // Sat
    assert.equal(weekStart('2026-12-06'), '2026-12-06'); // Sun starts a new week
    assert.equal(weekStart('2026-11-29'), '2026-11-29'); // Sun
  });

  it('every week: lands on the start date weekday', () => {
    const r = { kind: 'weekly', every: 1 } as const;
    assert.equal(occurrenceOnOrBefore(r, '2026-12-02', '2026-12-01'), null, 'not before it starts');
    assert.equal(occurrenceOnOrBefore(r, '2026-11-25', '2026-12-02'), '2026-12-02');
    assert.equal(occurrenceOnOrBefore(r, '2026-11-25', '2026-12-05'), '2026-12-02');
  });

  it('every 2 weeks: skips the week in between', () => {
    const r = { kind: 'weekly', every: 2 } as const;
    assert.equal(occurrenceOnOrBefore(r, '2026-11-25', '2026-12-02'), '2026-11-25');
    assert.equal(occurrenceOnOrBefore(r, '2026-11-25', '2026-12-09'), '2026-12-09');
  });

  it('every month: same day of month, or the last day in shorter months', () => {
    const r = { kind: 'monthly' } as const;
    assert.equal(occurrenceOnOrBefore(r, '2026-10-15', '2026-12-02'), '2026-11-15');
    assert.equal(occurrenceOnOrBefore(r, '2026-10-31', '2026-11-30'), '2026-11-30');
    assert.equal(occurrenceOnOrBefore(r, '2026-01-31', '2027-02-28'), '2027-02-28');
  });

  it('every day: every day from the start', () => {
    assert.equal(occurrenceOnOrBefore({ kind: 'daily' }, '2026-11-01', '2026-12-02'), '2026-12-02');
    assert.equal(occurrenceOnOrBefore({ kind: 'daily' }, '2026-12-05', '2026-12-02'), null);
  });

  it('describes repeats in plain words', () => {
    assert.equal(describeRecurrence({ kind: 'daily' }, '2026-12-02'), 'Every day');
    assert.equal(describeRecurrence({ kind: 'weekly', every: 1 }, '2026-12-02'), 'Every week on Wednesday');
    assert.equal(describeRecurrence({ kind: 'weekly', every: 2 }, '2026-12-02'), 'Every 2 weeks on Wednesday');
    assert.equal(describeRecurrence({ kind: 'monthly' }, '2026-12-02'), 'Every month on the 2nd');
    assert.equal(describeRecurrence({ kind: 'per_week', times: 5 }, null), '5 days a week');
    assert.equal(describeRecurrence({ kind: 'per_week', times: 1 }, null), '1 day a week');
  });
});
