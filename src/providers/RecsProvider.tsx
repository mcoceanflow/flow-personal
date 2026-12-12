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
import { today } from '@/lib/dates';
import type { PersonChoice } from '@/lib/people';
import type { Mention, Rec } from '@/lib/recs';
import { useAuth } from './AuthProvider';
import { useEvents } from './EventsProvider';

export type RecPatch = Partial<Pick<Rec, 'title' | 'kind' | 'notes' | 'finished_on'>>;

type RecsState = {
  recs: Rec[];
  mentions: Mention[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  /** Adds it with one mention (today) from each person chosen. Resolves to its id (null on error). */
  addRec: (fields: { kind: string; title: string; notes?: string | null }, who: PersonChoice[]) => Promise<string | null>;
  updateRec: (id: string, patch: RecPatch) => Promise<void>;
  deleteRec: (id: string) => Promise<void>;
  /** One more mention from each of these people (new ones are added to Flow), on `day` (default today). */
  addMentions: (recId: string, who: PersonChoice[], day?: string) => Promise<void>;
  /** Remove these mentions (e.g. the latest one from someone, or all of theirs). */
  removeMentions: (ids: string[]) => Promise<void>;
};

const RecsContext = createContext<RecsState | null>(null);

function message(err: unknown): string {
  return err instanceof Error ? err.message : String((err as { message?: string }).message ?? err);
}

/**
 * Recommendations and who made them, synced with Supabase like the other providers: changes show
 * straight away and the list reloads from the server if one is rejected. People come from
 * EventsProvider (the same Flow people as on events).
 */
export function RecsProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const { ensurePeople } = useEvents();
  const [recs, setRecs] = useState<Rec[]>([]);
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const recsRef = useRef(recs);
  const mentionsRef = useRef(mentions);
  const commitRecs = useCallback((next: Rec[]) => {
    recsRef.current = next;
    setRecs(next);
  }, []);
  const commitMentions = useCallback((next: Mention[]) => {
    mentionsRef.current = next;
    setMentions(next);
  }, []);

  const load = useCallback(
    () =>
      Promise.all([
        supabase.from('recommendations').select('*'),
        supabase.from('recommendation_mentions').select('*'),
      ]),
    [],
  );
  const apply = useCallback(
    ([r, m]: Awaited<ReturnType<typeof load>>) => {
      const err = r.error ?? m.error;
      if (err) setError(err.message);
      else {
        setError(null);
        commitRecs((r.data ?? []) as Rec[]);
        commitMentions((m.data ?? []) as Mention[]);
      }
      setLoading(false);
    },
    [commitRecs, commitMentions],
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

  const fail = useCallback(
    (err: unknown) => {
      setError(message(err));
      refresh();
    },
    [refresh],
  );

  /** Insert one mention per person id; placeholders show at once and are swapped for the saved rows. */
  const insertMentions = useCallback(
    async (recId: string, personIds: string[], day: string) => {
      if (!personIds.length) return;
      const now = Date.now();
      const temps: Mention[] = personIds.map((person_id, i) => ({
        id: `temp-${now}-${i}`,
        recommendation_id: recId,
        person_id,
        user_id: userId ?? '',
        recommended_on: day,
        // Stagger the times so the order you picked them in is kept.
        created_at: new Date(now + i).toISOString(),
      }));
      commitMentions([...mentionsRef.current, ...temps]);
      const { data, error: err } = await supabase
        .from('recommendation_mentions')
        .insert(personIds.map((person_id) => ({ recommendation_id: recId, person_id, recommended_on: day })))
        .select();
      if (err || !data) return fail(err ?? 'Could not save who recommended it');
      const ids = new Set(temps.map((t) => t.id));
      commitMentions([...mentionsRef.current.filter((m) => !ids.has(m.id)), ...(data as Mention[])]);
    },
    [commitMentions, fail, userId],
  );

  const addRec = useCallback(
    async (fields: { kind: string; title: string; notes?: string | null }, who: PersonChoice[]) => {
      const row = { kind: fields.kind, title: fields.title.trim(), notes: fields.notes?.trim() || null };
      if (!row.title) return null;
      const tempId = `temp-${Date.now()}`;
      const now = new Date().toISOString();
      commitRecs([
        ...recsRef.current,
        { id: tempId, user_id: userId ?? '', finished_on: null, created_at: now, updated_at: now, ...row },
      ]);
      const [saved, personIds] = await Promise.all([
        supabase.from('recommendations').insert(row).select().single(),
        who.length ? ensurePeople(who) : Promise.resolve([] as string[]),
      ]);
      if (saved.error || !saved.data) {
        fail(saved.error ?? 'Could not save the recommendation');
        return null;
      }
      const rec = saved.data as Rec;
      commitRecs(recsRef.current.map((r) => (r.id === tempId ? rec : r)));
      if (personIds?.length) await insertMentions(rec.id, personIds, today());
      return rec.id;
    },
    [commitRecs, ensurePeople, fail, insertMentions, userId],
  );

  const updateRec = useCallback(
    async (id: string, patch: RecPatch) => {
      commitRecs(recsRef.current.map((r) => (r.id === id ? { ...r, ...patch } : r)));
      const { error: err } = await supabase.from('recommendations').update(patch).eq('id', id);
      if (err) fail(err);
    },
    [commitRecs, fail],
  );

  const deleteRec = useCallback(
    async (id: string) => {
      commitRecs(recsRef.current.filter((r) => r.id !== id));
      commitMentions(mentionsRef.current.filter((m) => m.recommendation_id !== id));
      const { error: err } = await supabase.from('recommendations').delete().eq('id', id);
      if (err) fail(err);
    },
    [commitMentions, commitRecs, fail],
  );

  const addMentions = useCallback(
    async (recId: string, who: PersonChoice[], day?: string) => {
      if (!who.length) return;
      // Already in Flow: show it straight away. New people need saving first.
      const ids = who.every((c) => c.personId) ? who.map((c) => c.personId!) : await ensurePeople(who);
      if (ids) await insertMentions(recId, ids, day ?? today());
    },
    [ensurePeople, insertMentions],
  );

  const removeMentions = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      commitMentions(mentionsRef.current.filter((m) => !ids.includes(m.id)));
      const saved = ids.filter((id) => !id.startsWith('temp-'));
      if (!saved.length) return;
      const { error: err } = await supabase.from('recommendation_mentions').delete().in('id', saved);
      if (err) fail(err);
    },
    [commitMentions, fail],
  );

  return (
    <RecsContext.Provider
      value={{ recs, mentions, loading, error, refresh, addRec, updateRec, deleteRec, addMentions, removeMentions }}
    >
      {children}
    </RecsContext.Provider>
  );
}

export function useRecs(): RecsState {
  const ctx = useContext(RecsContext);
  if (!ctx) throw new Error('useRecs must be used inside RecsProvider');
  return ctx;
}
