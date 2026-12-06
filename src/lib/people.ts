/** People you've added in Flow and who was at which event. Pure functions, unit tested. */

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
    const resolved: PersonChoice = match ? { personId: match.id, name: match.name } : { ...c, name };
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
