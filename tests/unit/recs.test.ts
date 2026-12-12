/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Person } from '../../src/lib/people';
import {
  countByKind,
  countLine,
  daysLabel,
  filterRecs,
  findSame,
  kindLabel,
  recLine,
  recsFromPerson,
  sortRecs,
  summarize,
  type Mention,
  type Rec,
} from '../../src/lib/recs';

const person = (id: string, name: string): Person => ({ id, user_id: 'u', name, contact_id: null, created_at: '', updated_at: '' });
const sam = person('p1', 'Sam');
const alex = person('p2', 'Alex');
const jo = person('p3', 'Jo');

const rec = (id: string, title: string, kind = 'tv', fields: Partial<Rec> = {}): Rec => ({
  id,
  user_id: 'u',
  kind,
  title,
  notes: null,
  finished_on: null,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  ...fields,
});
let n = 0;
const mention = (recId: string, personId: string, day: string): Mention => ({
  id: `m${++n}`,
  recommendation_id: recId,
  person_id: personId,
  user_id: 'u',
  recommended_on: day,
  created_at: `2026-12-01T10:00:${String(n).padStart(2, '0')}Z`,
});

const bear = rec('r1', 'The Bear');
const severance = rec('r2', 'Severance');
const dune = rec('r3', 'Dune', 'book');
const pitt = rec('r4', 'The Pitt', 'tv', { finished_on: '2026-12-10' });
const recs = [bear, severance, dune, pitt];
const mentions = [
  mention('r1', 'p1', '2026-11-02'),
  mention('r1', 'p1', '2026-12-05'), // Sam told me twice
  mention('r1', 'p2', '2026-11-20'),
  mention('r2', 'p3', '2026-12-08'),
  mention('r3', 'p2', '2026-10-01'),
  mention('r3', 'p3', '2026-10-01'),
  mention('r4', 'p1', '2026-09-01'),
  mention('r4', 'gone', '2026-09-02'), // someone no longer in Flow
];
const all = summarize(recs, mentions, [sam, alex, jo]);
const byTitle = (t: string) => all.find((s) => s.rec.title === t)!;

describe('recommendations', () => {
  it('counts every mention and groups them by person, in the order they first recommended it', () => {
    const s = byTitle('The Bear');
    assert.equal(s.count, 3);
    assert.deepEqual(
      s.recommenders.map((r) => [r.person.name, r.count, r.days]),
      [
        ['Sam', 2, ['2026-11-02', '2026-12-05']],
        ['Alex', 1, ['2026-11-20']],
      ],
    );
    assert.equal(s.lastDay, '2026-12-05');
    assert.equal(byTitle('The Pitt').count, 1, 'skips people no longer in Flow');
  });

  it('sorts most recommended first, ties by most recently recommended', () => {
    assert.deepEqual(
      sortRecs(all, 'most').map((s) => s.rec.title),
      ['The Bear', 'Dune', 'Severance', 'The Pitt'],
    );
    assert.deepEqual(
      sortRecs(all, 'newest').map((s) => s.rec.title),
      ['Severance', 'The Bear', 'Dune', 'The Pitt'],
    );
  });

  it('a recommendation nobody has made yet sorts by when you added it', () => {
    const lone = summarize([rec('r9', 'Andor', 'tv', { created_at: '2026-12-11T10:00:00Z' })], [], [])[0];
    assert.deepEqual(
      sortRecs([...all, lone], 'newest').map((s) => s.rec.title)[0],
      'Andor',
    );
    assert.equal(sortRecs([...all, lone], 'most').at(-1)!.rec.title, 'Andor');
  });

  it('filters by kind, finished, and a search of titles or people', () => {
    const titles = (f: Parameters<typeof filterRecs>[1]) => filterRecs(all, f).map((s) => s.rec.title).sort();
    assert.deepEqual(titles({ kind: null, finished: false, query: '' }), ['Dune', 'Severance', 'The Bear']);
    assert.deepEqual(titles({ kind: 'tv', finished: false, query: '' }), ['Severance', 'The Bear']);
    assert.deepEqual(titles({ kind: null, finished: true, query: '' }), ['The Pitt']);
    assert.deepEqual(titles({ kind: null, finished: false, query: 'jo' }), ['Dune', 'Severance']);
    assert.deepEqual(titles({ kind: null, finished: false, query: ' bear ' }), ['The Bear']);
  });

  it('counts each kind for the chips', () => {
    assert.deepEqual(countByKind(all, false), { tv: 2, book: 1 });
    assert.deepEqual(countByKind(all, true), { tv: 1 });
  });

  it('finds one you already have, ignoring case, spaces and a leading "The"', () => {
    assert.equal(findSame(recs, 'tv', '  the  bear ')?.id, 'r1');
    assert.equal(findSame(recs, 'tv', 'Bear')?.id, 'r1');
    assert.equal(findSame(recs, 'movie', 'The Bear'), undefined, 'a movie with the same name is something else');
    assert.equal(findSame(recs, 'tv', ''), undefined);
  });

  it('describes who recommended it and how often', () => {
    assert.equal(recLine(byTitle('The Bear'), true), 'TV show · Sam ×2 & Alex');
    assert.equal(recLine(byTitle('Dune'), false), 'Alex & Jo');
    assert.equal(recLine(summarize([rec('x', 'X')], [], [])[0], false), 'Nobody yet');
    assert.equal(countLine(byTitle('The Bear')), 'Recommended 3 times by 2 people');
    assert.equal(countLine(byTitle('Severance')), 'Recommended once');
    assert.equal(kindLabel('book'), 'Book');
    assert.equal(kindLabel('recipe'), 'recipe');
  });

  it('labels the days someone recommended it', () => {
    assert.equal(daysLabel(['2026-11-02', '2026-12-05'], '2026-12-12'), 'Nov 2 & Dec 5');
    assert.equal(daysLabel(['2025-03-04', '2026-12-12', '2026-12-12'], '2026-12-12'), 'Mar 4, 2025 & Today ×2');
  });

  it('lists what one person recommended, most recent first', () => {
    assert.deepEqual(
      recsFromPerson('p1', all).map((x) => [x.summary.rec.title, x.mine.count]),
      [
        ['The Bear', 2],
        ['The Pitt', 1],
      ],
    );
    assert.deepEqual(recsFromPerson('nobody', all), []);
  });
});
