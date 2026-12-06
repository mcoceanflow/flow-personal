/** Places you've been, and every event at each one. Pure functions, unit tested. */
import { occurrencesBetween, type CalEvent, type EventException, type Occurrence } from './events';
import { addDays, fromDayString, toDayString } from './dates';

export type Place = {
  id: string;
  user_id: string;
  name: string;
  /** Filled in later, when a place is matched to Apple Maps. */
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  maps_id: string | null;
  created_at: string;
  updated_at: string;
};

/** The place chosen in the "Where?" picker: one already in Flow, or a new name to add on save. */
export type PlaceChoice = { placeId?: string; name: string };

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Point a choice at the place already in Flow where there is one (same place, or the same name
 * typed again, ignoring case and spaces), so "The Fox" is only ever one place. Null if blank.
 */
export function resolvePlace(choice: PlaceChoice | null, places: Place[]): PlaceChoice | null {
  if (!choice) return null;
  const name = choice.name.trim();
  if (!name) return null;
  const match =
    (choice.placeId && places.find((p) => p.id === choice.placeId)) ||
    places.find((p) => norm(p.name) === norm(name));
  return match ? { placeId: match.id, name: match.name } : { name };
}

/**
 * How many events point at each place (a repeating one counts once, plus any week moved to
 * another place), and the latest day one was there.
 */
export function placeUsage(events: CalEvent[], exceptions: EventException[]): Map<string, { count: number; last: string }> {
  const map = new Map<string, { count: number; last: string }>();
  const add = (id: string | null | undefined, day: string) => {
    if (!id) return;
    const u = map.get(id) ?? { count: 0, last: '' };
    u.count += 1;
    if (day > u.last) u.last = day;
    map.set(id, u);
  };
  const seriesPlace = new Map(events.map((e) => [e.id, e.place_id ?? null]));
  for (const e of events) add(e.place_id, e.start_date);
  for (const x of exceptions) {
    if (x.cancelled || !x.date || !x.place_id) continue;
    // A week of a series that's somewhere else counts there; one at its usual place doesn't count twice.
    if (x.place_id === seriesPlace.get(x.event_id)) {
      const u = map.get(x.place_id);
      if (u && x.date > u.last) u.last = x.date;
    } else add(x.place_id, x.date);
  }
  return map;
}

/**
 * Places whose name contains `query`. With no query, the ones you've used most recently come
 * first; while typing, names that start with it come first, then A-Z.
 */
export function matchPlaces(
  places: Place[],
  query: string,
  usage: Map<string, { count: number; last: string }> = new Map(),
): Place[] {
  const q = norm(query);
  const hits = places.filter((p) => !q || p.name.toLowerCase().includes(q));
  return hits.sort((a, b) => {
    if (q) {
      const as = a.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bs = b.name.toLowerCase().startsWith(q) ? 0 : 1;
      if (as !== bs) return as - bs;
    } else {
      const al = usage.get(a.id)?.last ?? '';
      const bl = usage.get(b.id)?.last ?? '';
      if (al !== bl) return al < bl ? 1 : -1;
    }
    return a.name.localeCompare(b.name);
  });
}

/** Whether `name` (typed) is already exactly one of `places` (so there's nothing new to add). */
export function isKnownPlace(places: Place[], name: string): boolean {
  return places.some((p) => norm(p.name) === norm(name));
}

/**
 * Every event at a place: past ones (up to and including today) newest first, and upcoming ones
 * soonest first. Repeating events count each time they happened there; at most `upcomingLimit`
 * upcoming ones are listed (a weekly class would otherwise fill the page).
 */
export function placeHistory(
  placeId: string,
  events: CalEvent[],
  exceptions: EventException[],
  today: string,
  upcomingLimit = 5,
): { past: Occurrence[]; upcoming: Occurrence[] } {
  // Only events that are, or have a changed occurrence, at this place.
  const ids = new Set(events.filter((e) => e.place_id === placeId).map((e) => e.id));
  for (const x of exceptions) if (x.place_id === placeId) ids.add(x.event_id);
  return eventHistory(ids, events, exceptions, today, upcomingLimit, (o) => o.place_id === placeId);
}

/**
 * Every occurrence of the given events (series), split into past (newest first, today counts as
 * past) and the next few coming up. `keep` filters single occurrences (e.g. only those at a place).
 */
export function eventHistory(
  ids: Set<string>,
  events: CalEvent[],
  exceptions: EventException[],
  today: string,
  upcomingLimit = 5,
  keep: (o: Occurrence) => boolean = () => true,
): { past: Occurrence[]; upcoming: Occurrence[] } {
  const relevant = events.filter((e) => ids.has(e.id));
  if (!relevant.length) return { past: [], upcoming: [] };
  let from = today;
  for (const e of relevant) if (e.start_date < from) from = e.start_date;
  for (const x of exceptions) if (ids.has(x.event_id) && x.date && x.date < from) from = x.date;
  let to = toDayString(addDays(fromDayString(today), 366));
  for (const e of relevant) if (!e.recurrence && e.start_date > to) to = e.start_date;
  for (const x of exceptions) if (ids.has(x.event_id) && x.date && x.date > to) to = x.date;
  const all = occurrencesBetween(
    relevant,
    exceptions.filter((x) => ids.has(x.event_id)),
    from,
    to,
  ).filter(keep);
  return {
    past: all.filter((o) => o.date <= today).reverse(),
    upcoming: all.filter((o) => o.date > today).slice(0, upcomingLimit),
  };
}

/** "1 event", "12 events". */
export function eventsLabel(n: number): string {
  return n === 1 ? '1 event' : `${n} events`;
}

/** Occurrences (already in order) grouped by year, keeping that order: [["2026", [...]], ["2025", [...]]]. */
export function groupByYear(occurrences: Occurrence[]): [string, Occurrence[]][] {
  const groups: [string, Occurrence[]][] = [];
  for (const o of occurrences) {
    const year = o.date.slice(0, 4);
    const last = groups.at(-1);
    if (last && last[0] === year) last[1].push(o);
    else groups.push([year, [o]]);
  }
  return groups;
}
