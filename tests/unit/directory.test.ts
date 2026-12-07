/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CalEvent, EventException } from '../../src/lib/events';
import type { EventPerson, Person } from '../../src/lib/people';
import type { Place } from '../../src/lib/places';
import { directory, filterEntries } from '../../src/lib/directory';

const person = (id: string, name: string): Person => ({ id, user_id: 'u', name, contact_id: null, created_at: '', updated_at: '' });
const place = (id: string, name: string): Place => ({
  id, user_id: 'u', name, address: null, latitude: null, longitude: null, maps_id: null, created_at: '', updated_at: '',
});
const link = (event_id: string, person_id: string): EventPerson => ({ event_id, person_id, user_id: 'u', created_at: '' });

function ev(id: string, fields: Partial<CalEvent> = {}): CalEvent {
  return {
    id, user_id: 'u', title: id, notes: null, location: null, place_id: null, start_date: '2026-12-01',
    start_time: null, end_time: null, recurrence: null, ended_on: null, created_at: '', updated_at: '', ...fields,
  };
}
function ex(event: CalEvent, original: string, fields: Partial<EventException> = {}): EventException {
  return {
    id: `${event.id}-${original}`, user_id: 'u', event_id: event.id, original_date: original, cancelled: false,
    date: original, start_time: null, end_time: null, title: event.title, location: null, place_id: null,
    notes: null, created_at: '', updated_at: '', ...fields,
  };
}

const TODAY = '2026-12-06'; // a Sunday

describe('People & Places list', () => {
  const sam = person('sam', 'Sam');
  const alex = person('alex', 'Alex');
  const jo = person('jo', 'Jo');
  const zed = person('zed', 'Zed');
  const fox = place('fox', 'The Fox');
  const gym = place('gym', 'Gym');
  const cafe = place('cafe', 'Cafe');

  const show1 = ev('show1', { place_id: 'fox', start_date: '2019-03-04' });
  const show2 = ev('show2', { place_id: 'fox', start_date: '2024-10-12' });
  // Weekly on Sundays from Nov 1; Nov 15 moved to the Fox.
  const lesson = ev('lesson', { place_id: 'gym', start_date: '2026-11-01', recurrence: { kind: 'weekly', every: 1 } });
  const moved = ex(lesson, '2026-11-15', { place_id: 'fox' });
  const dinner = ev('dinner', { start_date: '2026-12-20' }); // only in the future

  const result = directory(
    [zed, jo, alex, sam],
    [cafe, gym, fox],
    [link('show1', 'sam'), link('show2', 'sam'), link('lesson', 'alex'), link('dinner', 'jo')],
    [show1, show2, lesson, dinner],
    [moved],
    TODAY,
  );

  it('counts every time with someone, including each week of a repeating event', () => {
    const byId = new Map(result.people.map((e) => [e.item.id, e]));
    assert.deepEqual(byId.get('sam'), { item: sam, count: 2, last: '2024-10-12', next: null });
    // Nov 1, 8, 15, 22, 29 and today: 6 times; next Sunday is coming up.
    assert.deepEqual(byId.get('alex'), { item: alex, count: 6, last: '2026-12-06', next: '2026-12-13' });
    assert.deepEqual(byId.get('jo'), { item: jo, count: 0, last: null, next: '2026-12-20' });
    assert.deepEqual(byId.get('zed'), { item: zed, count: 0, last: null, next: null });
  });

  it('counts a moved week at the place it moved to', () => {
    const byId = new Map(result.places.map((e) => [e.item.id, e]));
    assert.equal(byId.get('gym')?.count, 5);
    assert.deepEqual(byId.get('fox'), { item: fox, count: 3, last: '2026-11-15', next: null });
    assert.equal(byId.get('cafe')?.count, 0);
  });

  it('lists the most recent first, then coming up, then the rest A-Z', () => {
    assert.deepEqual(result.people.map((e) => e.item.name), ['Alex', 'Sam', 'Jo', 'Zed']);
    assert.deepEqual(result.places.map((e) => e.item.name), ['Gym', 'The Fox', 'Cafe']);
  });

  it('searches by name', () => {
    assert.deepEqual(filterEntries(result.places, 'FOX').map((e) => e.item.name), ['The Fox']);
    assert.equal(filterEntries(result.people, '  ').length, 4);
  });

  it('handles nothing yet', () => {
    const none = directory([sam], [], [], [], [], TODAY);
    assert.deepEqual(none.people, [{ item: sam, count: 0, last: null, next: null }]);
    assert.deepEqual(none.places, []);
  });
});
