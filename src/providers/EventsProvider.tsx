import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';
import type { CalEvent, EventException, EventPatch, Occurrence, OccurrenceFields } from '@/lib/events';
import { resolveChoices, type EventPerson, type Person, type PersonChoice } from '@/lib/people';
import { resolvePlace, type MapsInfo, type Place, type PlaceChoice } from '@/lib/places';
import { useAuth } from './AuthProvider';

export type NewEvent = Omit<EventPatch, 'title' | 'start_date'> & { title: string; start_date: string };

type EventsState = {
  events: CalEvent[];
  exceptions: EventException[];
  /** Flow's people, and who was at which event. */
  people: Person[];
  eventPeople: EventPerson[];
  /** Places you've been. */
  places: Place[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Resolves to the new event's id (null if it couldn't be saved). */
  addEvent: (event: NewEvent) => Promise<string | null>;
  updateEvent: (id: string, patch: EventPatch) => Promise<void>;
  /** Removes the event and, for a repeating one, every occurrence. */
  deleteEvent: (id: string) => Promise<void>;
  /** Change just this occurrence of a repeating event. */
  changeOccurrence: (occ: Occurrence, fields: OccurrenceFields) => Promise<void>;
  /** Cancel just this occurrence of a repeating event. */
  cancelOccurrence: (occ: Occurrence) => Promise<void>;
  /** Change this occurrence and all after it (ends the old series here, starts a new one). */
  /** Resolves to the id of the series that now carries the change (null on error). */
  changeFuture: (occ: Occurrence, next: NewEvent) => Promise<string | null>;
  /** Set who was at an event: adds new people (from contacts or typed names) as needed. */
  setEventPeople: (eventId: string, choices: PersonChoice[]) => Promise<void>;
  /**
   * The Flow ids of the chosen people, in order, adding new ones (from contacts or typed names)
   * first. Null if they couldn't be saved.
   */
  ensurePeople: (choices: PersonChoice[]) => Promise<string[] | null>;
  /**
   * The id of the place chosen in the "Where?" picker, adding it to Flow first if it's new
   * (null for no place, or if it couldn't be saved).
   */
  ensurePlace: (choice: PlaceChoice | null) => Promise<string | null>;
  /** Match a place to Apple Maps (where it is), or clear that with null. */
  setPlaceMaps: (id: string, maps: MapsInfo | null) => Promise<void>;
  /** Rename a place; every event there shows the new name. */
  renamePlace: (id: string, name: string) => Promise<void>;
  /** Rename someone in Flow (shows everywhere they're listed; their phone contact isn't changed). */
  renamePerson: (id: string, name: string) => Promise<void>;
  /** Delete this occurrence and all after it. */
  deleteFuture: (occ: Occurrence) => Promise<void>;
};

const EventsContext = createContext<EventsState | null>(null);

function message(err: unknown): string {
  return err instanceof Error ? err.message : String((err as { message?: string }).message ?? err);
}

/**
 * The signed-in user's calendar events, synced with Supabase like TasksProvider: changes show
 * straight away and the list reloads from the server if one is rejected.
 */
export function EventsProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [exceptions, setExceptions] = useState<EventException[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [eventPeople, setEventPeopleState] = useState<EventPerson[]>([]);
  const [places, setPlaces] = useState<Place[]>([]);
  const placesRef = useRef(places);
  const commitPlaces = useCallback((next: Place[]) => {
    placesRef.current = next;
    setPlaces(next);
  }, []);
  const peopleRef = useRef(people);
  const linksRef = useRef(eventPeople);
  const commitPeople = useCallback((next: Person[]) => {
    peopleRef.current = next;
    setPeople(next);
  }, []);
  const commitLinks = useCallback((next: EventPerson[]) => {
    linksRef.current = next;
    setEventPeopleState(next);
  }, []);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const eventsRef = useRef(events);
  const exceptionsRef = useRef(exceptions);

  const commitEvents = useCallback((next: CalEvent[]) => {
    eventsRef.current = next;
    setEvents(next);
  }, []);
  const commitExceptions = useCallback((next: EventException[]) => {
    exceptionsRef.current = next;
    setExceptions(next);
  }, []);

  const load = useCallback(async () => {
    const [e, x, p, l, pl] = await Promise.all([
      supabase.from('events').select('*').order('start_date', { ascending: true }),
      supabase.from('event_exceptions').select('*'),
      supabase.from('people').select('*'),
      supabase.from('event_people').select('*'),
      supabase.from('places').select('*'),
    ]);
    return { e, x, p, l, pl };
  }, []);

  const apply = useCallback(
    ({ e, x, p, l, pl }: Awaited<ReturnType<typeof load>>) => {
      const err = e.error ?? x.error ?? p.error ?? l.error ?? pl.error;
      if (err) {
        setError(err.message);
      } else {
        setError(null);
        commitEvents((e.data ?? []) as CalEvent[]);
        commitExceptions((x.data ?? []) as EventException[]);
        commitPeople((p.data ?? []) as Person[]);
        commitLinks((l.data ?? []) as EventPerson[]);
        commitPlaces((pl.data ?? []) as Place[]);
      }
      setLoading(false);
    },
    [commitEvents, commitExceptions, commitPeople, commitLinks, commitPlaces],
  );

  const refresh = useCallback(async () => {
    if (!userId) return;
    apply(await load());
  }, [userId, load, apply]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    load().then((r) => {
      if (!cancelled) apply(r);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, load, apply]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  /** Run requests in order; on the first error, show it and reload what the server has. */
  const run = useCallback(
    async (...requests: (() => PromiseLike<{ error: unknown }>)[]) => {
      for (const request of requests) {
        const { error: err } = await request();
        if (err) {
          setError(message(err));
          refresh();
          return;
        }
      }
    },
    [refresh],
  );

  const draftEvent = useCallback(
    (fields: NewEvent, id: string): CalEvent => {
      const now = new Date().toISOString();
      return {
        id,
        user_id: userId ?? '',
        notes: null,
        location: null,
        place_id: null,
        end_date: null,
        start_time: null,
        end_time: null,
        recurrence: null,
        ended_on: null,
        created_at: now,
        updated_at: now,
        ...fields,
      };
    },
    [userId],
  );

  /** Insert an event: shows a placeholder at once, then swaps in the saved row. */
  const insertEvent = useCallback(
    async (fields: NewEvent) => {
      const tempId = `temp-${Date.now()}`;
      commitEvents([...eventsRef.current, draftEvent(fields, tempId)]);
      const { data, error: err } = await supabase.from('events').insert(fields).select().single();
      if (err || !data) {
        setError(message(err ?? 'Could not save the event'));
        refresh();
        return null;
      }
      commitEvents(eventsRef.current.map((e) => (e.id === tempId ? (data as CalEvent) : e)));
      return (data as CalEvent).id;
    },
    [commitEvents, draftEvent, refresh],
  );

  const addEvent = useCallback((event: NewEvent) => insertEvent(event), [insertEvent]);

  const updateEvent = useCallback(
    async (id: string, patch: EventPatch) => {
      commitEvents(eventsRef.current.map((e) => (e.id === id ? { ...e, ...patch } : e)));
      await run(() => supabase.from('events').update(patch).eq('id', id));
    },
    [commitEvents, run],
  );

  const deleteEvent = useCallback(
    async (id: string) => {
      commitEvents(eventsRef.current.filter((e) => e.id !== id));
      commitExceptions(exceptionsRef.current.filter((x) => x.event_id !== id));
      commitLinks(linksRef.current.filter((l) => l.event_id !== id));
      await run(() => supabase.from('events').delete().eq('id', id));
    },
    [commitEvents, commitExceptions, commitLinks, run],
  );

  /** Save an exception for one occurrence (replacing any earlier one for that day). */
  const upsertException = useCallback(
    async (occ: Occurrence, fields: Partial<EventException>) => {
      const row = {
        event_id: occ.event.id,
        original_date: occ.originalDate,
        cancelled: false,
        date: null,
        end_date: null,
        start_time: null,
        end_time: null,
        title: null,
        location: null,
        place_id: null,
        notes: null,
        ...fields,
      };
      const now = new Date().toISOString();
      const rest = exceptionsRef.current.filter(
        (x) => !(x.event_id === row.event_id && x.original_date === row.original_date),
      );
      commitExceptions([
        ...rest,
        { id: `temp-${Date.now()}`, user_id: userId ?? '', created_at: now, updated_at: now, ...row },
      ]);
      await run(() => supabase.from('event_exceptions').upsert(row, { onConflict: 'event_id,original_date' }));
    },
    [commitExceptions, run, userId],
  );

  const changeOccurrence = useCallback(
    // A one-day occurrence keeps end_date empty, like events made before several-day ones.
    (occ: Occurrence, f: OccurrenceFields) =>
      upsertException(occ, { ...f, end_date: f.end_date > f.date ? f.end_date : null }),
    [upsertException],
  );

  const cancelOccurrence = useCallback(
    (occ: Occurrence) => upsertException(occ, { cancelled: true }),
    [upsertException],
  );

  const changeFuture = useCallback(
    async (occ: Occurrence, next: NewEvent) => {
      const e = occ.event;
      if (occ.originalDate <= e.start_date) {
        // The first one: change the whole series, and drop one-off changes (they'd no longer line up).
        commitExceptions(exceptionsRef.current.filter((x) => x.event_id !== e.id));
        commitEvents(eventsRef.current.map((x) => (x.id === e.id ? { ...x, ...next } : x)));
        await run(
          () => supabase.from('event_exceptions').delete().eq('event_id', e.id),
          () => supabase.from('events').update(next).eq('id', e.id),
        );
        return e.id;
      }
      // Later: the old series stops here and a new one carries on.
      commitEvents(eventsRef.current.map((x) => (x.id === e.id ? { ...x, ended_on: occ.originalDate } : x)));
      const { error: err } = await supabase.from('events').update({ ended_on: occ.originalDate }).eq('id', e.id);
      if (err) {
        setError(message(err));
        refresh();
        return null;
      }
      return insertEvent(next);
    },
    [commitEvents, commitExceptions, insertEvent, refresh, run],
  );

  const ensurePeople = useCallback(
    async (choices: PersonChoice[]) => {
      const resolved = resolveChoices(choices, peopleRef.current);
      // Add anyone new to Flow's people first.
      const fresh = resolved.filter((c) => !c.personId);
      let created: Person[] = [];
      if (fresh.length) {
        const { data, error: err } = await supabase
          .from('people')
          .insert(fresh.map((c) => ({ name: c.name, contact_id: c.contactId ?? null })))
          .select();
        if (err || !data) {
          setError(message(err ?? 'Could not add people'));
          refresh();
          return null;
        }
        created = data as Person[];
        commitPeople([...peopleRef.current, ...created]);
      }
      // Flow people you just added to your phone's contacts get linked to that contact.
      const linked = resolved.filter((c) => c.personId && c.contactId);
      if (linked.length) {
        const byId = new Map(linked.map((c) => [c.personId!, c.contactId!]));
        commitPeople(peopleRef.current.map((p) => (byId.has(p.id) ? { ...p, contact_id: byId.get(p.id)! } : p)));
        await run(...linked.map((c) => () => supabase.from('people').update({ contact_id: c.contactId }).eq('id', c.personId!)));
      }
      // In the order they were picked.
      let next = 0;
      return resolved.map((c) => c.personId ?? created[next++]?.id).filter((id): id is string => !!id);
    },
    [commitPeople, refresh, run],
  );

  const setEventPeople = useCallback(
    async (eventId: string, choices: PersonChoice[]) => {
      const ids = await ensurePeople(choices);
      if (!ids) return;
      const current = linksRef.current.filter((l) => l.event_id === eventId).map((l) => l.person_id);
      const added = ids.filter((id) => !current.includes(id));
      const removed = current.filter((id) => !ids.includes(id));
      if (!added.length && !removed.length) return;
      const now = new Date().toISOString();
      commitLinks([
        ...linksRef.current.filter((l) => !(l.event_id === eventId && removed.includes(l.person_id))),
        // Stagger the times so the order you picked them in is kept.
        ...added.map((person_id, i) => ({
          event_id: eventId,
          person_id,
          user_id: userId ?? '',
          created_at: new Date(Date.parse(now) + i).toISOString(),
        })),
      ]);
      await run(
        ...(removed.length
          ? [() => supabase.from('event_people').delete().eq('event_id', eventId).in('person_id', removed)]
          : []),
        ...(added.length
          ? [() => supabase.from('event_people').insert(added.map((person_id) => ({ event_id: eventId, person_id })))]
          : []),
      );
    },
    [commitLinks, ensurePeople, run, userId],
  );

  const setPlaceMaps = useCallback(
    async (id: string, maps: MapsInfo | null) => {
      const fields = maps ?? { address: null, latitude: null, longitude: null, maps_id: null };
      commitPlaces(placesRef.current.map((p) => (p.id === id ? { ...p, ...fields } : p)));
      await run(() => supabase.from('places').update(fields).eq('id', id));
    },
    [commitPlaces, run],
  );

  const ensurePlace = useCallback(
    async (choice: PlaceChoice | null) => {
      const resolved = resolvePlace(choice, placesRef.current);
      if (!resolved) return null;
      if (resolved.placeId) {
        // A place you'd typed before, now picked from Apple Maps: it's on the map from now on.
        if (resolved.maps) await setPlaceMaps(resolved.placeId, resolved.maps);
        return resolved.placeId;
      }
      const { data, error: err } = await supabase
        .from('places')
        .insert({ name: resolved.name, ...(resolved.maps ?? {}) })
        .select()
        .single();
      if (err || !data) {
        setError(message(err ?? 'Could not add the place'));
        refresh();
        return null;
      }
      commitPlaces([...placesRef.current, data as Place]);
      return (data as Place).id;
    },
    [commitPlaces, refresh, setPlaceMaps],
  );

  const renamePlace = useCallback(
    async (id: string, raw: string) => {
      const name = raw.trim();
      if (!name) return;
      commitPlaces(placesRef.current.map((p) => (p.id === id ? { ...p, name } : p)));
      // The events keep the name in `location` too, for everything that shows it.
      commitEvents(eventsRef.current.map((e) => (e.place_id === id ? { ...e, location: name } : e)));
      commitExceptions(exceptionsRef.current.map((x) => (x.place_id === id ? { ...x, location: name } : x)));
      await run(
        () => supabase.from('places').update({ name }).eq('id', id),
        () => supabase.from('events').update({ location: name }).eq('place_id', id),
        () => supabase.from('event_exceptions').update({ location: name }).eq('place_id', id),
      );
    },
    [commitEvents, commitExceptions, commitPlaces, run],
  );

  const renamePerson = useCallback(
    async (id: string, raw: string) => {
      const name = raw.trim();
      if (!name) return;
      commitPeople(peopleRef.current.map((p) => (p.id === id ? { ...p, name } : p)));
      await run(() => supabase.from('people').update({ name }).eq('id', id));
    },
    [commitPeople, run],
  );

  const deleteFuture = useCallback(
    async (occ: Occurrence) => {
      if (occ.originalDate <= occ.event.start_date) return deleteEvent(occ.event.id);
      return updateEvent(occ.event.id, { ended_on: occ.originalDate });
    },
    [deleteEvent, updateEvent],
  );

  return (
    <EventsContext.Provider
      value={{
        events,
        exceptions,
        people,
        eventPeople,
        places,
        loading,
        error,
        refresh,
        addEvent,
        updateEvent,
        deleteEvent,
        changeOccurrence,
        cancelOccurrence,
        changeFuture,
        deleteFuture,
        setEventPeople,
        ensurePeople,
        ensurePlace,
        setPlaceMaps,
        renamePlace,
        renamePerson,
      }}
    >
      {children}
    </EventsContext.Provider>
  );
}

export function useEvents(): EventsState {
  const ctx = useContext(EventsContext);
  if (!ctx) throw new Error('useEvents must be used inside EventsProvider');
  return ctx;
}
