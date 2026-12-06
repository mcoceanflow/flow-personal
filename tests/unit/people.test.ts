/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findNewContact, matchPeople, needsContact, peopleByEvent, resolveChoices, splitName, withNames, type Person } from '../../src/lib/people';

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
});
