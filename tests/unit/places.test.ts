/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CalEvent, EventException } from '../../src/lib/events';
import {
  cameraFor,
  eventsLabel,
  findMapsMatch,
  isOnMap,
  mapsUrl,
  metersBetween,
  searchNear,
  groupByYear,
  isKnownPlace,
  matchPlaces,
  placeHistory,
  placeUsage,
  resolvePlace,
  type Place,
} from '../../src/lib/places';

function place(id: string, name: string): Place {
  return { id, user_id: 'u', name, address: null, latitude: null, longitude: null, maps_id: null, created_at: '', updated_at: '' };
}

function ev(title: string, fields: Partial<CalEvent> = {}): CalEvent {
  return {
    id: title,
    user_id: 'u',
    title,
    notes: null,
    location: null,
    place_id: null,
    start_date: '2026-12-03',
    start_time: null,
    end_time: null,
    recurrence: null,
    ended_on: null,
    created_at: '',
    updated_at: '',
    ...fields,
  };
}

function ex(event: CalEvent, original: string, fields: Partial<EventException> = {}): EventException {
  return {
    id: `${event.id}-${original}`,
    user_id: 'u',
    event_id: event.id,
    original_date: original,
    cancelled: false,
    date: original,
    start_time: null,
    end_time: null,
    title: event.title,
    location: null,
    place_id: null,
    notes: null,
    created_at: '',
    updated_at: '',
    ...fields,
  };
}

const fox = place('fox', 'The Fox Theatre');
const gym = place('gym', 'Gym');

describe('places', () => {
  it('reuses the place already in Flow for the same name, whatever the case or spaces', () => {
    assert.deepEqual(resolvePlace({ name: '  the fox theatre ' }, [fox, gym]), { placeId: 'fox', name: 'The Fox Theatre' });
    assert.deepEqual(resolvePlace({ placeId: 'gym', name: 'Gym' }, [fox, gym]), { placeId: 'gym', name: 'Gym' });
    assert.deepEqual(resolvePlace({ name: 'Fox' }, [fox, gym]), { name: 'Fox' }); // a different name is a new place
    assert.equal(resolvePlace({ name: '   ' }, [fox]), null);
    assert.equal(resolvePlace(null, [fox]), null);
    assert.equal(isKnownPlace([fox], 'THE FOX THEATRE'), true);
    assert.equal(isKnownPlace([fox], 'Fox'), false);
  });

  it('lists recent places first, and matches by name while typing', () => {
    const bar = place('bar', 'Fox & Hound');
    const usage = placeUsage(
      [ev('show', { place_id: 'fox', start_date: '2025-01-01' }), ev('lift', { place_id: 'gym', start_date: '2026-11-01' })],
      [],
    );
    assert.deepEqual(matchPlaces([fox, gym, bar], '', usage).map((p) => p.id), ['gym', 'fox', 'bar']);
    // Names that start with what you typed come first.
    assert.deepEqual(matchPlaces([fox, gym, bar], 'fox', usage).map((p) => p.id), ['bar', 'fox']);
  });

  it('counts events and changed occurrences at each place', () => {
    const series = ev('class', { place_id: 'gym', recurrence: { kind: 'weekly', every: 1 } });
    const usage = placeUsage(
      [ev('a', { place_id: 'fox', start_date: '2020-03-04' }), ev('b', { place_id: 'fox', start_date: '2024-05-06' }), series],
      [
        ex(series, '2026-12-10', { place_id: 'fox', date: '2026-12-10' }),
        ex(series, '2026-12-17', { cancelled: true, place_id: 'fox' }),
        ex(series, '2026-12-24', { place_id: 'gym', date: '2026-12-26' }), // moved day, same place: not counted twice
      ],
    );
    assert.deepEqual(usage.get('fox'), { count: 3, last: '2026-12-10' });
    assert.deepEqual(usage.get('gym'), { count: 1, last: '2026-12-26' });
  });

  it('lists every event at a place: past newest first, upcoming soonest first', () => {
    const events = [
      ev('Hamilton', { place_id: 'fox', start_date: '2019-03-04' }),
      ev('Wicked', { place_id: 'fox', start_date: '2024-10-12' }),
      ev('Elsewhere', { place_id: 'gym', start_date: '2025-01-01' }),
      ev('Les Mis', { place_id: 'fox', start_date: '2027-02-01' }),
    ];
    const h = placeHistory('fox', events, [], '2026-12-06');
    assert.deepEqual(h.past.map((o) => o.title), ['Wicked', 'Hamilton']);
    assert.deepEqual(h.upcoming.map((o) => o.title), ['Les Mis']);
  });

  it('counts a repeating event each time it was there, and follows a one-off move to another place', () => {
    const lesson = ev('Lesson', { place_id: 'gym', start_date: '2026-11-01', recurrence: { kind: 'weekly', every: 1 } });
    // Sundays; Nov 15's lesson was at the Fox instead. Today (Dec 6) counts as past.
    const moved = ex(lesson, '2026-11-15', { place_id: 'fox', location: 'The Fox Theatre' });
    const atGym = placeHistory('gym', [lesson], [moved], '2026-12-06', 2);
    assert.deepEqual(atGym.past.map((o) => o.date), ['2026-12-06', '2026-11-29', '2026-11-22', '2026-11-08', '2026-11-01']);
    assert.deepEqual(atGym.upcoming.map((o) => o.date), ['2026-12-13', '2026-12-20']); // limited to 2
    const atFox = placeHistory('fox', [lesson], [moved], '2026-12-06');
    assert.deepEqual(atFox.past.map((o) => o.date), ['2026-11-15']);
    assert.deepEqual(atFox.upcoming, []);
  });

  it('includes one-off events far in the future', () => {
    const h = placeHistory('fox', [ev('Far', { place_id: 'fox', start_date: '2029-06-01' })], [], '2026-12-06');
    assert.deepEqual(h.upcoming.map((o) => o.title), ['Far']);
  });

  it('groups by year and labels counts', () => {
    const h = placeHistory(
      'fox',
      [ev('a', { place_id: 'fox', start_date: '2024-01-01' }), ev('b', { place_id: 'fox', start_date: '2024-06-01' }), ev('c', { place_id: 'fox', start_date: '2026-01-01' })],
      [],
      '2026-12-06',
    );
    assert.deepEqual(groupByYear(h.past).map(([y, l]) => [y, l.map((o) => o.title)]), [['2026', ['c']], ['2024', ['b', 'a']]]);
    assert.equal(eventsLabel(1), '1 event');
    assert.equal(eventsLabel(4), '4 events');
  });

  describe('Apple Maps', () => {
    const at = (p: Place, latitude: number, longitude: number, maps_id: string | null = null): Place => ({
      ...p,
      latitude,
      longitude,
      maps_id,
      address: '2025 Telegraph Ave, Oakland, CA',
    });
    const foxOnMap = at(fox, 37.8115, -122.2697, 'I-fox');
    const maps = (latitude: number, longitude: number, maps_id: string | null = null) => ({
      address: '2025 Telegraph Ave, Oakland, CA',
      latitude,
      longitude,
      maps_id,
    });

    it('knows which places are on the map', () => {
      assert.equal(isOnMap(foxOnMap), true);
      assert.equal(isOnMap(fox), false);
    });

    it('measures distance', () => {
      // Oakland to San Francisco is about 13 km.
      const d = metersBetween({ latitude: 37.8044, longitude: -122.2712 }, { latitude: 37.7749, longitude: -122.4194 });
      assert.ok(d > 12_000 && d < 14_500, String(d));
    });

    it('a Maps pick that is already one of your places is that place, keeping your name', () => {
      // Same Apple Maps id, even with Apple's different name.
      assert.deepEqual(resolvePlace({ name: 'Fox Theater', maps: maps(37.8115, -122.2697, 'I-fox') }, [foxOnMap]), {
        placeId: 'fox',
        name: 'The Fox Theatre',
      });
      // No id (older iPhone): same name at the same spot.
      assert.equal(findMapsMatch(maps(37.81151, -122.26975), 'the fox theatre', [foxOnMap])?.id, 'fox');
      // Same name somewhere else is a different place.
      assert.equal(findMapsMatch(maps(40.7, -74.0), 'The Fox Theatre', [foxOnMap]), undefined);
    });

    it('a Maps pick with the name of a place you typed before puts that place on the map', () => {
      const m = maps(37.8115, -122.2697, 'I-fox');
      assert.deepEqual(resolvePlace({ name: 'The Fox Theatre', maps: m }, [fox, gym]), {
        placeId: 'fox',
        name: 'The Fox Theatre',
        maps: m,
      });
    });

    it('a new Maps pick is a new place with its location', () => {
      const m = maps(37.77, -122.42, 'I-new');
      assert.deepEqual(resolvePlace({ name: 'Nopa', maps: m }, [foxOnMap, gym]), { name: 'Nopa', maps: m });
    });

    it('links to Apple Maps', () => {
      assert.equal(
        mapsUrl({ name: 'The Fox & Co', latitude: 37.8, longitude: -122.27 }),
        'https://maps.apple.com/?q=The%20Fox%20%26%20Co&ll=37.8,-122.27',
      );
    });

    it('searches around the most recent place on the map', () => {
      const gymOnMap = at(gym, 47.6, -122.3);
      const usage = new Map([
        ['fox', { count: 1, last: '2026-01-01' }],
        ['gym', { count: 1, last: '2026-11-01' }],
      ]);
      assert.deepEqual(searchNear([foxOnMap, gymOnMap], usage), { latitude: 47.6, longitude: -122.3, radius: 80_000 });
      assert.equal(searchNear([fox, gym], usage), null);
    });

    it('fits the camera around every pin', () => {
      assert.equal(cameraFor([]), null);
      const one = cameraFor([{ latitude: 37.8, longitude: -122.27 }]);
      assert.deepEqual(one?.coordinates, { latitude: 37.8, longitude: -122.27 });
      assert.ok(one!.zoom >= 13, String(one?.zoom));
      const bay = cameraFor([
        { latitude: 37.8, longitude: -122.27 },
        { latitude: 37.77, longitude: -122.42 },
      ]);
      const country = cameraFor([
        { latitude: 37.8, longitude: -122.27 },
        { latitude: 40.7, longitude: -74.0 },
      ]);
      assert.ok(bay!.zoom > country!.zoom, `${bay?.zoom} vs ${country?.zoom}`);
      assert.ok(country!.zoom >= 2 && country!.zoom <= 6, String(country?.zoom));
    });
  });
});
