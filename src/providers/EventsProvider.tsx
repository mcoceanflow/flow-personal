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
import { useAuth } from './AuthProvider';

export type NewEvent = Omit<EventPatch, 'title' | 'start_date'> & { title: string; start_date: string };

type EventsState = {
  events: CalEvent[];
  exceptions: EventException[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addEvent: (event: NewEvent) => Promise<void>;
  updateEvent: (id: string, patch: EventPatch) => Promise<void>;
  /** Removes the event and, for a repeating one, every occurrence. */
  deleteEvent: (id: string) => Promise<void>;
  /** Change just this occurrence of a repeating event. */
  changeOccurrence: (occ: Occurrence, fields: OccurrenceFields) => Promise<void>;
  /** Cancel just this occurrence of a repeating event. */
  cancelOccurrence: (occ: Occurrence) => Promise<void>;
  /** Change this occurrence and all after it (ends the old series here, starts a new one). */
  changeFuture: (occ: Occurrence, next: NewEvent) => Promise<void>;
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
    const [e, x] = await Promise.all([
      supabase.from('events').select('*').order('start_date', { ascending: true }),
      supabase.from('event_exceptions').select('*'),
    ]);
    return { e, x };
  }, []);

  const apply = useCallback(
    ({ e, x }: Awaited<ReturnType<typeof load>>) => {
      if (e.error || x.error) {
        setError((e.error ?? x.error)!.message);
      } else {
        setError(null);
        commitEvents((e.data ?? []) as CalEvent[]);
        commitExceptions((x.data ?? []) as EventException[]);
      }
      setLoading(false);
    },
    [commitEvents, commitExceptions],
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
        return;
      }
      commitEvents(eventsRef.current.map((e) => (e.id === tempId ? (data as CalEvent) : e)));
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
      await run(() => supabase.from('events').delete().eq('id', id));
    },
    [commitEvents, commitExceptions, run],
  );

  /** Save an exception for one occurrence (replacing any earlier one for that day). */
  const upsertException = useCallback(
    async (occ: Occurrence, fields: Partial<EventException>) => {
      const row = {
        event_id: occ.event.id,
        original_date: occ.originalDate,
        cancelled: false,
        date: null,
        start_time: null,
        end_time: null,
        title: null,
        location: null,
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
    (occ: Occurrence, f: OccurrenceFields) => upsertException(occ, { ...f }),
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
        return;
      }
      // Later: the old series stops here and a new one carries on.
      commitEvents(eventsRef.current.map((x) => (x.id === e.id ? { ...x, ended_on: occ.originalDate } : x)));
      const { error: err } = await supabase.from('events').update({ ended_on: occ.originalDate }).eq('id', e.id);
      if (err) {
        setError(message(err));
        refresh();
        return;
      }
      await insertEvent(next);
    },
    [commitEvents, commitExceptions, insertEvent, refresh, run],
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
