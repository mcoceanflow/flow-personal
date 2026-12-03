/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { autoScrollSpeed, groupRange, settleOffset, slotFor } from '../../src/lib/reorderMath';
import { parentDoneAfterToggle, stepProgress } from '../../src/lib/steps';
import { positionAfterMove, positionOf } from '../../src/lib/types';
import { task } from './helpers';

describe('press-and-hold reordering', () => {
  const h = () => 56; // every row 48 pt + 8 pt gap

  it('only moves among rows with the same date', () => {
    const groups = ['11-30', '12-02', '12-02', '12-02', null];
    assert.deepEqual(groupRange(groups, 2), { lo: 1, hi: 3 });
    assert.deepEqual(groupRange(groups, 0), { lo: 0, hi: 0 });
  });

  it('passes a neighbour once dragged more than halfway across it', () => {
    assert.equal(slotFor(27, 1, 0, 4, h), 1);
    assert.equal(slotFor(29, 1, 0, 4, h), 2);
    assert.equal(slotFor(90, 1, 0, 4, h), 3);
    assert.equal(slotFor(-29, 1, 0, 4, h), 0);
  });

  it('never leaves its group', () => {
    assert.equal(slotFor(1000, 1, 1, 3, h), 3);
    assert.equal(slotFor(-1000, 2, 1, 3, h), 1);
  });

  it('counts how far the list auto-scrolled when deciding the slot and the drop', () => {
    // Finger moved 10 pt, list scrolled 100 pt: the row is really ~110 pt down.
    assert.equal(slotFor(10 + 100, 0, 0, 9, h), 2);
    assert.equal(settleOffset(0, 2, h, 100), 112 - 100);
  });

  it('glides the floating copy exactly into its new slot', () => {
    assert.equal(settleOffset(1, 3, h), 112);
    assert.equal(settleOffset(3, 1, h), -112);
    assert.equal(settleOffset(2, 2, h), 0);
  });

  it('steps sit flush (no gap), so they move by exactly one row height', () => {
    const flush = () => 40;
    assert.equal(slotFor(21, 0, 0, 2, flush), 1);
    assert.equal(settleOffset(0, 2, flush), 80);
  });

  it('auto-scrolls only near the top/bottom edge, faster nearer the edge', () => {
    const at = (y: number) => autoScrollSpeed(y, 100, 600, 80, 14);
    assert.equal(at(400), 0);
    assert.ok(at(110) < 0 && at(110) < at(170), 'scrolls up near the top, faster nearer it');
    assert.ok(at(690) > 0 && at(690) > at(630), 'scrolls down near the bottom, faster nearer it');
    assert.equal(at(700), 14);
  });
});

describe('where a moved task lands (its saved position)', () => {
  const tasks = [task('A', { position: 1 }), task('B', { position: 2 }), task('C', { position: 3 })];

  it('lands halfway between its new neighbours', () => {
    assert.equal(positionAfterMove(tasks, 0, 1), 2.5); // A between B and C
    assert.equal(positionAfterMove(tasks, 2, 0), 0); // C before A
    assert.equal(positionAfterMove(tasks, 0, 2), 4); // A after C
  });

  it('ignores neighbours from another date', () => {
    const groups = ['12-02', '12-02', '12-03'];
    assert.equal(positionAfterMove(tasks, 0, 1, groups), 3); // only B counts, C is another day
  });

  it('falls back to creation time for old tasks without a position', () => {
    const old = task('Old', { position: null, created_at: '2026-12-01T00:00:00Z' });
    assert.equal(positionOf(old), Date.parse('2026-12-01T00:00:00Z') / 1000);
  });
});

describe('parents and their steps', () => {
  const steps = [
    { id: 'a', done: true },
    { id: 'b', done: false },
  ];

  it('finishing the last step finishes the parent', () => {
    assert.equal(parentDoneAfterToggle(steps, 'b', true), true);
  });

  it('unticking any step reopens the parent', () => {
    assert.equal(parentDoneAfterToggle([{ id: 'a', done: true }, { id: 'b', done: true }], 'a', false), false);
  });

  it('a step that isn’t the last doesn’t finish the parent', () => {
    assert.equal(parentDoneAfterToggle([...steps, { id: 'c', done: false }], 'b', true), false);
  });

  it('fills the progress pie by share of steps done', () => {
    assert.equal(stepProgress(steps), 0.5);
    assert.equal(stepProgress([]), 0);
  });
});
