/** The People & Places list: everyone and everywhere in Flow, most recent first. Pure, unit tested. */
import { occurrencesBetween, type CalEvent, type EventException } from './events';
import { addDays, fromDayString, toDayString } from './dates';
import type { EventPerson, Person } from './people';
import type { Place } from './places';

export type DirectoryEntry<T> = {
  item: T;
  /** Times you've been (occurrences up to and including today). */
  count: number;
  /** The latest of those days, or null if none yet. */
  last: string | null;
  /** The next day coming up, or null. */
  next: string | null;
};

/**
 * Tally every person and place: how many times, when last, and what's next. Repeating events
 * count each time they happened (people belong to the whole series; a week moved to another
 * place counts there). Ordered most recent first; then ones with only something coming up
 * (soonest first); then the rest A-Z.
 */
export function directory(
  people: Person[],
  places: Place[],
  links: EventPerson[],
  events: CalEvent[],
  exceptions: EventException[],
  today: string,
): { people: DirectoryEntry<Person>[]; places: DirectoryEntry<Place>[] } {
  const byEvent = new Map<string, string[]>();
  for (const l of links) byEvent.set(l.event_id, [...(byEvent.get(l.event_id) ?? []), l.person_id]);

  // Only events with someone or somewhere on them matter here.
  const ids = new Set<string>(byEvent.keys());
  for (const e of events) if (e.place_id) ids.add(e.id);
  for (const x of exceptions) if (x.place_id) ids.add(x.event_id);
  const relevant = events.filter((e) => ids.has(e.id));
  const ownExceptions = exceptions.filter((x) => ids.has(x.event_id));

  const personTally = new Map<string, { count: number; last: string | null; next: string | null }>();
  const placeTally = new Map<string, { count: number; last: string | null; next: string | null }>();
  const add = (map: typeof personTally, id: string, day: string) => {
    const t = map.get(id) ?? { count: 0, last: null, next: null };
    if (day <= today) {
      t.count += 1;
      if (!t.last || day > t.last) t.last = day;
    } else if (!t.next || day < t.next) t.next = day;
    map.set(id, t);
  };

  if (relevant.length) {
    let from = today;
    for (const e of relevant) if (e.start_date < from) from = e.start_date;
    for (const x of ownExceptions) if (x.date && x.date < from) from = x.date;
    let to = toDayString(addDays(fromDayString(today), 366));
    for (const e of relevant) if (!e.recurrence && e.start_date > to) to = e.start_date;
    for (const x of ownExceptions) if (x.date && x.date > to) to = x.date;
    for (const o of occurrencesBetween(relevant, ownExceptions, from, to)) {
      for (const pid of byEvent.get(o.event.id) ?? []) add(personTally, pid, o.date);
      if (o.place_id) add(placeTally, o.place_id, o.date);
    }
  }

  const entries = <T extends { id: string; name: string }>(items: T[], tally: typeof personTally) =>
    items
      .map((item) => ({ item, ...(tally.get(item.id) ?? { count: 0, last: null, next: null }) }))
      .sort((a, b) => {
        const rank = (e: DirectoryEntry<T>) => (e.last ? 0 : e.next ? 1 : 2);
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        if (a.last && b.last && a.last !== b.last) return a.last < b.last ? 1 : -1;
        if (!a.last && a.next && b.next && a.next !== b.next) return a.next < b.next ? -1 : 1;
        return a.item.name.localeCompare(b.item.name);
      });

  return { people: entries(people, personTally), places: entries(places, placeTally) };
}

/** Entries whose name contains `query` (case ignored); all of them for an empty query. */
export function filterEntries<T extends { name: string }>(list: DirectoryEntry<T>[], query: string): DirectoryEntry<T>[] {
  const q = query.trim().toLowerCase();
  return q ? list.filter((e) => e.item.name.toLowerCase().includes(q)) : list;
}
