/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMinutes,
  agendaRange,
  agendaDays,
  byDay,
  dayOfSpan,
  eventsOnDay,
  formatDayRange,
  tripsDuring,
  daysBetween,
  maxSpan,
  occurrenceOf,
  spanBands,
  spanOf,
  timeOnDay,
  oneOffOnly,
  dayAtOffset,
  formatTimeRange,
  monthGrid,
  occurrencesBetween,
  splitForFuture,
  swipeMonthStep,
  type CalEvent,
  type EventException,
} from '../../src/lib/events';
import { freezeAt } from './helpers';

function ev(title: string, fields: Partial<CalEvent> = {}): CalEvent {
  return {
    id: title,
    user_id: 'u',
    title,
    notes: null,
    location: null,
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
    start_time: event.start_time,
    end_time: event.end_time,
    title: event.title,
    location: event.location,
    notes: event.notes,
    created_at: '',
    updated_at: '',
    ...fields,
  };
}

const days = (list: { date: string }[]) => list.map((o) => o.date);

describe('event occurrences', () => {
  it('a one-off event shows on its day only', () => {
    const e = ev('Hamilton', { start_date: '2026-12-12', start_time: '19:30:00', location: 'Orpheum' });
    const occ = occurrencesBetween([e], [], '2026-12-01', '2026-12-31');
    assert.deepEqual(days(occ), ['2026-12-12']);
    assert.equal(occ[0].start_time, '19:30');
    assert.equal(occ[0].location, 'Orpheum');
    assert.equal(occurrencesBetween([e], [], '2026-12-13', '2026-12-31').length, 0);
  });

  it('weekly training repeats on Thursdays from its start', () => {
    const e = ev('Training', { start_date: '2026-12-03', recurrence: { kind: 'weekly', every: 1 } });
    assert.deepEqual(days(occurrencesBetween([e], [], '2026-11-01', '2026-12-31')), [
      '2026-12-03',
      '2026-12-10',
      '2026-12-17',
      '2026-12-24',
      '2026-12-31',
    ]);
  });

  it('every 2 weeks, every day and every month', () => {
    const two = ev('Two', { start_date: '2026-12-03', recurrence: { kind: 'weekly', every: 2 } });
    assert.deepEqual(days(occurrencesBetween([two], [], '2026-12-01', '2026-12-31')), [
      '2026-12-03',
      '2026-12-17',
      '2026-12-31',
    ]);
    const daily = ev('Daily', { start_date: '2026-12-30', recurrence: { kind: 'daily' } });
    assert.deepEqual(days(occurrencesBetween([daily], [], '2026-12-01', '2027-01-02')), [
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
    const monthly = ev('Rent', { start_date: '2026-10-31', recurrence: { kind: 'monthly' } });
    assert.deepEqual(days(occurrencesBetween([monthly], [], '2026-11-01', '2027-02-28')), [
      '2026-11-30',
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
    ]);
  });

  it('a cancelled week disappears; a moved week shows on its new day', () => {
    const e = ev('Guitar', { start_date: '2026-12-03', start_time: '17:00', recurrence: { kind: 'weekly', every: 1 } });
    const occ = occurrencesBetween(
      [e],
      [ex(e, '2026-12-10', { cancelled: true }), ex(e, '2026-12-17', { date: '2026-12-18', start_time: '18:00' })],
      '2026-12-01',
      '2026-12-24',
    );
    assert.deepEqual(days(occ), ['2026-12-03', '2026-12-18', '2026-12-24']);
    const moved = occ[1];
    assert.equal(moved.changed, true);
    assert.equal(moved.originalDate, '2026-12-17');
    assert.equal(moved.start_time, '18:00');
    assert.equal(moved.key, 'Guitar:2026-12-17');
  });

  it('a week moved into the range from outside it still shows', () => {
    const e = ev('Guitar', { start_date: '2026-12-03', recurrence: { kind: 'weekly', every: 1 } });
    const occ = occurrencesBetween([e], [ex(e, '2026-12-03', { date: '2026-12-01' })], '2026-11-01', '2026-12-02');
    assert.deepEqual(days(occ), ['2026-12-01']);
  });

  it('stopping a series hides it from that day on, including changed weeks after it', () => {
    const e = ev('Guitar', { start_date: '2026-12-03', recurrence: { kind: 'weekly', every: 1 }, ended_on: '2026-12-17' });
    const occ = occurrencesBetween([e], [ex(e, '2026-12-24', { date: '2026-12-25' })], '2026-12-01', '2026-12-31');
    assert.deepEqual(days(occ), ['2026-12-03', '2026-12-10']);
  });

  it('finds one occurrence for the edit screen, with its change applied', () => {
    const e = ev('Guitar', { start_date: '2026-12-03', recurrence: { kind: 'weekly', every: 1 } });
    const xs = [ex(e, '2026-12-10', { cancelled: true }), ex(e, '2026-12-17', { date: '2026-12-19', location: 'Studio B' })];
    assert.equal(occurrenceOf(e, xs, '2026-12-03')?.date, '2026-12-03');
    assert.equal(occurrenceOf(e, xs, '2026-12-10'), null, 'cancelled');
    assert.equal(occurrenceOf(e, xs, '2026-12-11'), null, 'not a Thursday');
    const moved = occurrenceOf(e, xs, '2026-12-17');
    assert.equal(moved?.date, '2026-12-19');
    assert.equal(moved?.location, 'Studio B');
  });

  it('adds minutes to a time without passing midnight', () => {
    assert.equal(addMinutes('18:30', 60), '19:30');
    assert.equal(addMinutes('23:30', 60), '23:59');
  });

  it('Flow mode keeps only one-off events', () => {
    const one = ev('Hamilton');
    const weekly = ev('Training', { recurrence: { kind: 'weekly', every: 1 } });
    assert.deepEqual(oneOffOnly([one, weekly]).map((e) => e.title), ['Hamilton']);
  });

  it('sorts all-day first, then by time', () => {
    const a = ev('Late', { start_time: '20:00' });
    const b = ev('Early', { start_time: '08:00:00' });
    const c = ev('Birthday');
    const occ = occurrencesBetween([a, b, c], [], '2026-12-03', '2026-12-03');
    assert.deepEqual(
      occ.map((o) => o.title),
      ['Birthday', 'Early', 'Late'],
    );
    assert.deepEqual([...byDay(occ).keys()], ['2026-12-03']);
  });

  it('edit all future: the first occurrence changes the series, a later one splits it', () => {
    const e = ev('Training', { start_date: '2026-12-03', recurrence: { kind: 'weekly', every: 1 } });
    assert.equal(splitForFuture(e, '2026-12-03'), 'update');
    assert.equal(splitForFuture(e, '2026-12-17'), 'split');
  });
});

describe('calendar layout', () => {
  it('month grid: whole Sunday-Saturday weeks', () => {
    const grid = monthGrid('2026-12-15');
    assert.equal(grid[0][0], '2026-11-29'); // Sunday before Dec 1 (a Tuesday)
    assert.equal(grid.at(-1)!.at(-1), '2027-01-02'); // Saturday after Dec 31
    assert.equal(grid.length, 5);
    assert.ok(grid.every((w) => w.length === 7));
    assert.equal(monthGrid('2026-02-10').length, 4); // Feb 2026 starts on a Sunday, 28 days
    assert.equal(monthGrid('2026-11-01')[0][0], '2026-11-01'); // Nov 1 2026 is a Sunday
  });

  it('agenda lists busy days plus today and the selected day', () => {
    const busy = new Map([['2026-12-10', []]]);
    assert.deepEqual(agendaDays(busy, ['2026-12-03', '2026-12-20', '2027-09-01'], '2026-12-01', '2027-06-30'), [
      '2026-12-03',
      '2026-12-10',
      '2026-12-20',
    ]);
  });

  it('the day at the top of the list follows scrolling', () => {
    const offsets = [
      { day: '2026-12-03', y: 0 },
      { day: '2026-12-10', y: 120 },
      { day: '2026-12-12', y: 300 },
    ];
    assert.equal(dayAtOffset(offsets, 0), '2026-12-03');
    assert.equal(dayAtOffset(offsets, 119), '2026-12-03');
    assert.equal(dayAtOffset(offsets, 125), '2026-12-10');
    assert.equal(dayAtOffset(offsets, 5000), '2026-12-12');
  });

  it('dragging the month: up = next month, down = previous, small drags spring back', () => {
    assert.equal(swipeMonthStep(-80, -100), 1);
    assert.equal(swipeMonthStep(80, 100), -1);
    assert.equal(swipeMonthStep(-20, -900), 1); // a quick flick
    assert.equal(swipeMonthStep(20, 900), -1);
    assert.equal(swipeMonthStep(-30, -200), 0);
    assert.equal(swipeMonthStep(5, 2000), 0); // barely moved
  });

  it('the list covers last month to six months ahead, or every one-off event in Flow mode', () => {
    assert.deepEqual(agendaRange('2026-12-05', '2026-12-01'), { from: '2026-11-01', to: '2027-06-30' });
    assert.deepEqual(agendaRange('2026-12-05', '2027-09-01'), { from: '2026-11-01', to: '2027-09-30' });
    const trip = ev('Trip', { start_date: '2027-10-14' });
    const old = ev('Concert', { start_date: '2024-03-02' });
    assert.deepEqual(agendaRange('2026-12-05', '2026-12-01', [trip, old]), { from: '2024-03-01', to: '2027-10-31' });
  });

  it('formats times', () => {
    assert.equal(formatTimeRange(null, null), 'All day');
    assert.equal(formatTimeRange('18:00', null), '6:00 PM');
    assert.equal(formatTimeRange('18:00:00', '19:30:00'), '6:00 – 7:30 PM');
    assert.equal(formatTimeRange('11:00', '13:00'), '11:00 AM – 1:00 PM');
    assert.equal(formatTimeRange('00:15', null), '12:15 AM');
  });
});

describe('events lasting several days', () => {
  const trip = ev('Mexico', { start_date: '2026-12-07', end_date: '2026-12-15' });

  it('is one occurrence, from its first to its last day', () => {
    const list = occurrencesBetween([trip], [], '2026-12-01', '2026-12-31');
    assert.equal(list.length, 1);
    assert.equal(list[0].date, '2026-12-07');
    assert.equal(list[0].end_date, '2026-12-15');
  });

  it('counts on any day it covers, even when it started before the range', () => {
    assert.equal(occurrencesBetween([trip], [], '2026-12-10', '2026-12-10').length, 1);
    assert.equal(occurrencesBetween([trip], [], '2026-12-15', '2026-12-20').length, 1);
    assert.equal(occurrencesBetween([trip], [], '2026-12-16', '2026-12-20').length, 0);
    assert.equal(occurrencesBetween([trip], [], '2026-12-01', '2026-12-06').length, 0);
  });

  it('is listed (and busy) on every one of its days, within the range', () => {
    const occ = occurrencesBetween([trip], [], '2026-12-10', '2026-12-31');
    const map = byDay(occ, '2026-12-10', '2026-12-31');
    assert.deepEqual([...map.keys()], ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']);
    assert.equal(byDay(occ).size, 9);
  });

  it('a one-day event keeps end_date = its day', () => {
    const [o] = occurrencesBetween([ev('Dentist')], [], '2026-12-03', '2026-12-03');
    assert.equal(o.end_date, '2026-12-03');
    assert.equal(dayOfSpan(o, '2026-12-03'), null);
    assert.equal(timeOnDay(o, '2026-12-03'), 'All day');
  });

  it('says which day of the trip it is', () => {
    const [o] = occurrencesBetween([trip], [], '2026-12-01', '2026-12-31');
    assert.deepEqual(dayOfSpan(o, '2026-12-07'), { day: 1, of: 9 });
    assert.deepEqual(dayOfSpan(o, '2026-12-15'), { day: 9, of: 9 });
  });

  it('a timed one shows its start on the first day, "Until" on the last, all day between', () => {
    const flight = ev('Red-eye', {
      start_date: '2026-12-07',
      end_date: '2026-12-09',
      start_time: '22:00:00',
      end_time: '06:30:00',
    });
    const [o] = occurrencesBetween([flight], [], '2026-12-01', '2026-12-31');
    assert.equal(timeOnDay(o, '2026-12-07'), '10:00 PM');
    assert.equal(timeOnDay(o, '2026-12-08'), 'All day');
    assert.equal(timeOnDay(o, '2026-12-09'), 'Until 6:30 AM');
  });

  it('sorts carried-over days with the all-day ones, above timed events', () => {
    const flight = ev('Red-eye', { start_date: '2026-12-07', end_date: '2026-12-08', start_time: '22:00', end_time: '06:00' });
    const lunch = ev('Lunch', { start_date: '2026-12-08', start_time: '12:00' });
    const early = ev('Gym', { start_date: '2026-12-07', start_time: '07:00' });
    const map = byDay(occurrencesBetween([lunch, flight, early], [], '2026-12-07', '2026-12-08'));
    assert.deepEqual(map.get('2026-12-07')!.map((o) => o.title), ['Gym', 'Red-eye']);
    assert.deepEqual(map.get('2026-12-08')!.map((o) => o.title), ['Red-eye', 'Lunch']);
  });

  it('a repeating one keeps its length each time, and one still going on `from` counts', () => {
    const weekend = ev('Cabin', {
      start_date: '2026-12-04',
      end_date: '2026-12-06',
      recurrence: { kind: 'weekly', every: 2 },
    });
    const list = occurrencesBetween([weekend], [], '2026-12-19', '2027-01-03');
    assert.deepEqual(
      list.map((o) => [o.date, o.end_date]),
      [
        ['2026-12-18', '2026-12-20'],
        ['2027-01-01', '2027-01-03'],
      ],
    );
  });

  it('a changed occurrence can have its own length', () => {
    const weekend = ev('Cabin', { start_date: '2026-12-04', end_date: '2026-12-06', recurrence: { kind: 'weekly', every: 2 } });
    const longer = ex(weekend, '2026-12-18', { date: '2026-12-18', end_date: '2026-12-22' });
    const list = occurrencesBetween([weekend], [longer], '2026-12-21', '2026-12-21');
    assert.deepEqual(list.map((o) => [o.date, o.end_date, o.changed]), [['2026-12-18', '2026-12-22', true]]);
    const one = occurrenceOf(weekend, [longer], '2026-12-18');
    assert.equal(one?.end_date, '2026-12-22');
  });

  it('joins the days of a trip into one band on the month grid', () => {
    const short = ev('Weekend', { start_date: '2026-12-12', end_date: '2026-12-13' });
    const bands = spanBands(occurrencesBetween([short, ev('Dentist')], [], '2026-12-01', '2026-12-31'));
    assert.deepEqual([...bands.entries()], [
      ['2026-12-12', { prev: false, next: true }],
      ['2026-12-13', { prev: true, next: false }],
    ]);
  });

  it('how long a repeating event may last', () => {
    assert.equal(maxSpan(null), Infinity);
    assert.equal(maxSpan({ kind: 'daily' }), 0);
    assert.equal(maxSpan({ kind: 'weekly', every: 1 }), 6);
    assert.equal(maxSpan({ kind: 'weekly', every: 2 }), 13);
    assert.equal(maxSpan({ kind: 'monthly' }), 27);
  });

  it('counts days across a daylight-saving change and a new year', () => {
    assert.equal(daysBetween('2026-11-01', '2026-11-02'), 1);
    assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2);
    assert.equal(daysBetween('2026-12-28', '2027-01-03'), 6);
    assert.equal(spanOf(trip), 8);
    assert.equal(spanOf(ev('x')), 0);
  });

  it('Flow mode reaches the last day of a far-off trip', () => {
    const far = ev('Japan', { start_date: '2027-09-28', end_date: '2027-10-06' });
    assert.equal(agendaRange('2026-12-07', '2026-12-01', [far]).to, '2027-10-31');
  });
});

describe('the "during a trip" note', () => {
  const trip = ev('Mexico', { start_date: '2026-12-07', end_date: '2026-12-15' });
  const dentist = ev('Dentist', { start_date: '2026-12-11', start_time: '09:00' });

  it('finds a trip covering the day, but not one-day events or the event itself', () => {
    assert.deepEqual(tripsDuring([trip, dentist], [], '2026-12-11', '2026-12-11').map((o) => o.title), ['Mexico']);
    assert.deepEqual(tripsDuring([trip, dentist], [], '2026-12-16', '2026-12-16'), []);
    assert.deepEqual(tripsDuring([trip], [], '2026-12-11', '2026-12-11', 'Mexico'), []);
  });

  it('a trip that overlaps another counts, and an end before the start is read as one day', () => {
    assert.equal(tripsDuring([trip], [], '2026-12-14', '2026-12-20').length, 1);
    assert.equal(tripsDuring([trip], [], '2026-12-15', '2026-12-01').length, 1);
  });

  it('formats the dates short, adding years only when it is not all this year', () => {
    const restore = freezeAt('2026-12-07T10:00');
    try {
      assert.equal(formatDayRange('2026-12-07', '2026-12-15'), 'Dec 7 – 15');
      assert.equal(formatDayRange('2026-11-28', '2026-12-03'), 'Nov 28 – Dec 3');
      assert.equal(formatDayRange('2026-12-28', '2027-01-03'), 'Dec 28, 2026 – Jan 3, 2027');
    } finally {
      restore();
    }
  });
});

describe('the day outlook on the Tasks tab', () => {
  const trip = ev('Mexico', { start_date: '2026-12-07', end_date: '2026-12-15' });
  const dentist = ev('Dentist', { start_date: '2026-12-11', start_time: '10:00', end_time: '11:00' });
  const dinner = ev('Dinner', { start_date: '2026-12-11', start_time: '19:30' });
  const training = ev('Training', { start_date: '2026-12-04', start_time: '18:00', recurrence: { kind: 'weekly', every: 1 } });

  it("lists the day's events: trips first, then by time, repeating ones included", () => {
    assert.deepEqual(
      eventsOnDay([dinner, training, dentist, trip], [], '2026-12-11').map((o) => o.title),
      ['Mexico', 'Dentist', 'Training', 'Dinner'],
    );
  });

  it('shows a trip on a middle day, and nothing on a free day', () => {
    assert.deepEqual(eventsOnDay([trip, dentist], [], '2026-12-09').map((o) => o.title), ['Mexico']);
    assert.deepEqual(eventsOnDay([trip, dentist], [], '2026-12-20'), []);
  });

  it('leaves out a cancelled week and follows a moved one', () => {
    const cancelled = ex(training, '2026-12-11', { cancelled: true });
    assert.deepEqual(eventsOnDay([training], [cancelled], '2026-12-11'), []);
    const moved = ex(training, '2026-12-18', { date: '2026-12-19' });
    assert.deepEqual(eventsOnDay([training], [moved], '2026-12-18'), []);
    assert.deepEqual(eventsOnDay([training], [moved], '2026-12-19').map((o) => o.title), ['Training']);
  });
});
