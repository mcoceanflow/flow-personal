/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CalEvent } from '../../src/lib/events';
import { findNewContact, personHistory, matchPeople, needsContact, peopleByEvent, resolveChoices, splitName, withNames, type Person } from '../../src/lib/people';

function person(id: string, name: string, contact_id: string | null = null): Person {
  return { id, user_id: 'u', name, contact_id, created_at: '', updated_at: '' };
}

const sam = person('p1', 'Sam Lee', 'contact-sam');
const alex = person('p2', 'Alex');

describe('people', () => {
  it('reuses existing people for the same person, contact or typed name', () => {
    const out = resolveChoices(
      [
        { personId: 'p1', name: 'Sam Lee' },
        { name: 'Sam (from contacts)', contactId: 'contact-sam' }, // same contact = same person
        { name: ' alex ' }, // typed name matching an existing person
        { name: 'Jo', contactId: 'contact-jo' }, // new from contacts
        { name: 'Pat' }, // new, typed
        { name: 'pat' }, // typed twice
        { name: '   ' }, // blank
      ],
      [sam, alex],
    );
    assert.deepEqual(out, [
      { personId: 'p1', name: 'Sam Lee' },
      { personId: 'p2', name: 'Alex' },
      { name: 'Jo', contactId: 'contact-jo' },
      { name: 'Pat' },
    ]);
  });

  it('lists each event’s people in the order added', () => {
    const links = [
      { event_id: 'e1', person_id: 'p2', user_id: 'u', created_at: '2026-12-05T10:00:01Z' },
      { event_id: 'e1', person_id: 'p1', user_id: 'u', created_at: '2026-12-05T10:00:00Z' },
      { event_id: 'e2', person_id: 'p2', user_id: 'u', created_at: '2026-12-05T10:00:00Z' },
      { event_id: 'e2', person_id: 'gone', user_id: 'u', created_at: '2026-12-05T10:00:00Z' },
    ];
    const map = peopleByEvent(links, [sam, alex]);
    assert.deepEqual(map.get('e1')!.map((p) => p.name), ['Sam Lee', 'Alex']);
    assert.deepEqual(map.get('e2')!.map((p) => p.name), ['Alex']);
  });

  it('searches Flow people by name', () => {
    assert.deepEqual(matchPeople([sam, alex], '').map((p) => p.name), ['Alex', 'Sam Lee']);
    assert.deepEqual(matchPeople([sam, alex], 'lee').map((p) => p.name), ['Sam Lee']);
  });

  it('writes who was there', () => {
    assert.equal(withNames([]), '');
    assert.equal(withNames(['Sam']), 'with Sam');
    assert.equal(withNames(['Sam', 'Alex']), 'with Sam & Alex');
    assert.equal(withNames(['Sam', 'Alex', 'Jo']), 'with Sam, Alex & Jo');
    assert.equal(withNames(['Sam', 'Alex', 'Jo', 'Pat', 'Kim']), 'with Sam, Alex & 3 others');
  });

  it('splits a name for a new phone contact', () => {
    assert.deepEqual(splitName('Jo'), { givenName: 'Jo' });
    assert.deepEqual(splitName('  Mary  Jane Smith '), { givenName: 'Mary Jane', familyName: 'Smith' });
  });

  it('knows who could be added to contacts', () => {
    assert.equal(needsContact({ name: 'Pat' }, [sam, alex]), true); // typed
    assert.equal(needsContact({ name: 'Jo', contactId: 'c' }, [sam, alex]), false); // from contacts
    assert.equal(needsContact({ personId: 'p1', name: 'Sam Lee' }, [sam, alex]), false); // linked
    assert.equal(needsContact({ personId: 'p2', name: 'Alex' }, [sam, alex]), true); // in Flow, not a contact
  });

  it('links an existing Flow person to the contact just made for them', () => {
    assert.deepEqual(resolveChoices([{ personId: 'p2', name: 'Alex', contactId: 'c-alex' }], [sam, alex]), [
      { personId: 'p2', name: 'Alex', contactId: 'c-alex' },
    ]);
    // Already linked: keeps its own contact.
    assert.deepEqual(resolveChoices([{ personId: 'p1', name: 'Sam Lee', contactId: 'other' }], [sam, alex]), [
      { personId: 'p1', name: 'Sam Lee' },
    ]);
  });

  it('finds the contact the New Contact form made', () => {
    const before = [{ id: 'a', name: 'Pat Old' }];
    // The new one with the same name.
    assert.equal(findNewContact(before, [...before, { id: 'b', name: 'pat  kim' }], 'Pat Kim'), 'b');
    // Name edited in the form, but only one new contact.
    assert.equal(findNewContact(before, [...before, { id: 'b', name: 'Patrick Kim' }], 'Pat Kim'), 'b');
    // Nothing new, or two new ones with other names: don't guess.
    assert.equal(findNewContact(before, before, 'Pat Kim'), null);
    assert.equal(findNewContact([], [{ id: 'b', name: 'X' }, { id: 'c', name: 'Y' }], 'Pat Kim'), null);
  });

  it('lists every event with someone, counting a repeating one each time', () => {
    const ev = (id: string, start_date: string, recurrence: CalEvent['recurrence'] = null): CalEvent => ({
      id, user_id: 'u', title: id, notes: null, location: null, place_id: null, start_date,
      start_time: null, end_time: null, recurrence, ended_on: null, created_at: '', updated_at: '',
    });
    const link = (event_id: string, person_id: string) => ({ event_id, person_id, user_id: 'u', created_at: '' });
    const events = [ev('Dinner', '2025-03-04'), ev('Climbing', '2026-11-22', { kind: 'weekly', every: 1 }), ev('Party', '2027-01-01'), ev('Solo', '2026-12-01')];
    const links = [link('Dinner', 'p1'), link('Climbing', 'p1'), link('Party', 'p1'), link('Solo', 'p2')];
    const h = personHistory('p1', links, events, [], '2026-12-06', 3);
    // Today counts as past; newest first.
    assert.deepEqual(h.past.map((o) => `${o.title} ${o.date}`), ['Climbing 2026-12-06', 'Climbing 2026-11-29', 'Climbing 2026-11-22', 'Dinner 2025-03-04']);
    assert.deepEqual(h.upcoming.map((o) => `${o.title} ${o.date}`), ['Climbing 2026-12-13', 'Climbing 2026-12-20', 'Climbing 2026-12-27']);
    assert.deepEqual(personHistory('nobody', links, events, [], '2026-12-06'), { past: [], upcoming: [] });
  });
});
