/** People you've added in Flow and who was at which event. Pure functions, unit tested. */
import type { CalEvent, EventException, Occurrence } from './events';
import { eventHistory } from './places';

export type Person = {
  id: string;
  user_id: string;
  name: string;
  /** The iPhone contact this person was picked from, if any (only meaningful on that phone). */
  contact_id: string | null;
  created_at: string;
  updated_at: string;
};

export type EventPerson = {
  event_id: string;
  person_id: string;
  user_id: string;
  created_at: string;
};

/**
 * Someone chosen in the people picker: an existing Flow person, or a new one (from a phone
 * contact or a typed name) that's created when the event is saved.
 */
export type PersonChoice = { personId?: string; name: string; contactId?: string | null };

/** Stable key for a choice, for lists and de-duplication. */
export function choiceKey(c: PersonChoice): string {
  if (c.personId) return `p:${c.personId}`;
  if (c.contactId) return `c:${c.contactId}`;
  return `n:${c.name.trim().toLowerCase()}`;
}

/**
 * Point each choice at an existing Flow person where there is one (same person, same contact,
 * or same name typed again), so the same friend isn't added twice.
 */
export function resolveChoices(choices: PersonChoice[], people: Person[]): PersonChoice[] {
  const out: PersonChoice[] = [];
  const seen = new Set<string>();
  for (const c of choices) {
    const name = c.name.trim();
    if (!name) continue;
    const match =
      (c.personId && people.find((p) => p.id === c.personId)) ||
      (c.contactId && people.find((p) => p.contact_id === c.contactId)) ||
      (!c.contactId && people.find((p) => p.name.trim().toLowerCase() === name.toLowerCase()));
    // A Flow person who wasn't a contact yet keeps the contact you just added them as.
    const resolved: PersonChoice = match
      ? { personId: match.id, name: match.name, ...(!match.contact_id && c.contactId ? { contactId: c.contactId } : {}) }
      : { ...c, name };
    const key = choiceKey(resolved);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(resolved);
  }
  return out;
}

/** Each event's people, by event id, in the order they were added. */
export function peopleByEvent(links: EventPerson[], people: Person[]): Map<string, Person[]> {
  const byId = new Map(people.map((p) => [p.id, p]));
  const map = new Map<string, Person[]>();
  const sorted = [...links].sort((a, b) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0));
  for (const l of sorted) {
    const p = byId.get(l.person_id);
    if (!p) continue;
    if (!map.has(l.event_id)) map.set(l.event_id, []);
    map.get(l.event_id)!.push(p);
  }
  return map;
}

/** Flow people whose name contains `query` (all of them, A-Z, if it's empty). */
export function matchPeople(people: Person[], query: string): Person[] {
  const q = query.trim().toLowerCase();
  return people
    .filter((p) => !q || p.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** "with Sam", "with Sam & Alex", "with Sam, Alex & Jo", "with Sam, Alex & 3 others". */
export function withNames(names: string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return `with ${names[0]}`;
  if (names.length <= 3) return `with ${names.slice(0, -1).join(', ')} & ${names.at(-1)}`;
  return `with ${names.slice(0, 2).join(', ')} & ${names.length - 2} others`;
}

/** "Mary Jane Smith" -> given "Mary Jane", family "Smith", for a new phone contact. */
export function splitName(raw: string): { givenName: string; familyName?: string } {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { givenName: parts[0] ?? '' };
  return { givenName: parts.slice(0, -1).join(' '), familyName: parts.at(-1) };
}

/** Is this choice someone who isn't linked to a phone contact (so could be added to Contacts)? */
export function needsContact(c: PersonChoice, people: Person[]): boolean {
  if (c.contactId) return false;
  if (!c.personId) return true;
  return !people.find((p) => p.id === c.personId)?.contact_id;
}

/**
 * After the iPhone's "New Contact" form saved someone, find the contact it made: one that wasn't
 * there before, preferring the same name (it may have been edited in the form). Null if unsure.
 */
export function findNewContact(
  before: { id: string }[],
  after: { id: string; name: string }[],
  name: string,
): string | null {
  const old = new Set(before.map((c) => c.id));
  const fresh = after.filter((c) => !old.has(c.id));
  const norm = (n: string) => n.trim().replace(/\s+/g, ' ').toLowerCase();
  const same = fresh.filter((c) => norm(c.name) === norm(name));
  if (same.length === 1) return same[0].id;
  if (same.length === 0 && fresh.length === 1) return fresh[0].id;
  return null;
}

/**
 * Every time you were with someone: each occurrence of the events they're on (people belong to
 * a whole series, so a repeating event counts every time), past newest first, then what's coming.
 */
export function personHistory(
  personId: string,
  links: EventPerson[],
  events: CalEvent[],
  exceptions: EventException[],
  today: string,
  upcomingLimit = 5,
): { past: Occurrence[]; upcoming: Occurrence[] } {
  const ids = new Set(links.filter((l) => l.person_id === personId).map((l) => l.event_id));
  return eventHistory(ids, events, exceptions, today, upcomingLimit);
}
