import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase';
import type { Completion, Task, TaskPatch } from '@/lib/types';
import { backdatedCompletion, today } from '@/lib/dates';
import { useAuth } from './AuthProvider';

type TasksState = {
  tasks: Task[];
  /** Ticks of repeating tasks (one per task per day). */
  completions: Completion[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addTask: (title: string, dueDate: string | null) => Promise<void>;
  updateTask: (id: string, patch: TaskPatch) => Promise<void>;
  /** Complete or un-complete. Pass `onDay` (a past day) to count the completion for that day. */
  toggleTask: (task: Task, onDay?: string) => Promise<void>;
  /** Set a task's manual sort position (drag to reorder). */
  moveTask: (id: string, position: number) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  /** Tick a repeating task off for `day` (or untick it). */
  setRecurringDone: (task: Task, day: string, done: boolean) => Promise<void>;
};

const TasksContext = createContext<TasksState | null>(null);

/**
 * Holds the signed-in user's tasks in memory and syncs every change to Supabase.
 * Changes are applied optimistically (UI updates instantly) and rolled back if the
 * server rejects them.
 */
export function TasksProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [completions, setCompletions] = useState<Completion[]>([]);
  const completionsRef = useRef<Completion[]>(completions);
  useEffect(() => {
    completionsRef.current = completions;
  }, [completions]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tasksRef = useRef<Task[]>(tasks);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const fetchTasks = useCallback(async () => {
    const [tasksRes, completionsRes] = await Promise.all([
      supabase.from('tasks').select('*').order('created_at', { ascending: true }),
      supabase.from('task_completions').select('*').order('day', { ascending: true }),
    ]);
    return {
      data: (tasksRes.data ?? []) as Task[],
      completions: (completionsRes.data ?? []) as Completion[],
      // Missing completions (e.g. before migration 0004) shouldn't hide the task list.
      completionsOk: !completionsRes.error,
      error: tasksRes.error?.message ?? null,
    };
  }, []);

  type FetchResult = Awaited<ReturnType<typeof fetchTasks>>;
  const applyResult = useCallback((result: FetchResult) => {
    if (result.error) {
      setError(result.error);
    } else {
      setError(null);
      setTasks(result.data);
      if (result.completionsOk) setCompletions(result.completions);
    }
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    applyResult(await fetchTasks());
  }, [userId, fetchTasks, applyResult]);

  // Load on sign-in. (The provider is keyed by user id in the root layout,
  // so signing out or switching accounts starts from a clean slate.)
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchTasks().then((result) => {
      if (!cancelled) applyResult(result);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, fetchTasks, applyResult]);

  // Re-sync whenever the app comes back to the foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const withRollback = useCallback(
    async (optimistic: (prev: Task[]) => Task[], request: () => PromiseLike<{ error: unknown }>) => {
      const snapshot = tasksRef.current;
      setTasks(optimistic(snapshot));
      const { error: err } = await request();
      if (err) {
        setTasks(snapshot);
        setError(err instanceof Error ? err.message : String((err as { message?: string }).message ?? err));
      }
    },
    [],
  );

  const addTask = useCallback(
    async (title: string, dueDate: string | null) => {
      if (!userId) return;
      const now = new Date().toISOString();
      const tempId = `temp-${Date.now()}`;
      const draft: Task = {
        id: tempId,
        user_id: userId,
        title,
        notes: null,
        due_date: dueDate,
        completed_at: null,
        position: Date.now() / 1000, // matches the DB default: new tasks go to the bottom
        created_at: now,
        updated_at: now,
      };
      setTasks((prev) => [...prev, draft]);
      const { data, error: err } = await supabase
        .from('tasks')
        .insert({ title, due_date: dueDate })
        .select()
        .single();
      if (err) {
        setTasks((prev) => prev.filter((t) => t.id !== tempId));
        setError(err.message);
      } else {
        setTasks((prev) => prev.map((t) => (t.id === tempId ? (data as Task) : t)));
      }
    },
    [userId],
  );

  const updateTask = useCallback(
    (id: string, patch: TaskPatch) =>
      withRollback(
        (prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        () => supabase.from('tasks').update(patch).eq('id', id),
      ),
    [withRollback],
  );

  const toggleTask = useCallback(
    (task: Task, onDay?: string) => {
      if (task.completed_at) return updateTask(task.id, { completed_at: null });
      const completedAt =
        onDay && onDay < today() ? backdatedCompletion(onDay) : new Date().toISOString();
      return updateTask(task.id, { completed_at: completedAt });
    },
    [updateTask],
  );

  const moveTask = useCallback(
    (id: string, position: number) => updateTask(id, { position }),
    [updateTask],
  );

  const deleteTask = useCallback(
    (id: string) =>
      withRollback(
        (prev) => {
          setCompletions((cs) => cs.filter((c) => c.task_id !== id));
          return prev.filter((t) => t.id !== id);
        },
        () => supabase.from('tasks').delete().eq('id', id),
      ),
    [withRollback],
  );

  const setRecurringDone = useCallback(
    async (task: Task, day: string, done: boolean) => {
      if (!userId) return;
      const snapshot = completionsRef.current;
      const fail = (message: string) => {
        setCompletions(snapshot);
        setError(message);
      };
      if (done) {
        if (snapshot.some((c) => c.task_id === task.id && c.day === day)) return;
        const completedAt = day < today() ? backdatedCompletion(day) : new Date().toISOString();
        const draft: Completion = {
          id: `temp-${Date.now()}`,
          user_id: userId,
          task_id: task.id,
          day,
          completed_at: completedAt,
        };
        setCompletions([...snapshot, draft]);
        const { data, error: err } = await supabase
          .from('task_completions')
          .insert({ task_id: task.id, day, completed_at: completedAt })
          .select()
          .single();
        if (err) fail(err.message);
        else setCompletions((prev) => prev.map((c) => (c.id === draft.id ? (data as Completion) : c)));
      } else {
        setCompletions(snapshot.filter((c) => !(c.task_id === task.id && c.day === day)));
        const { error: err } = await supabase
          .from('task_completions')
          .delete()
          .eq('task_id', task.id)
          .eq('day', day);
        if (err) fail(err.message);
      }
    },
    [userId],
  );

  const value = useMemo(
    () => ({
      tasks,
      completions,
      loading,
      error,
      refresh,
      addTask,
      updateTask,
      toggleTask,
      moveTask,
      deleteTask,
      setRecurringDone,
    }),
    [tasks, completions, loading, error, refresh, addTask, updateTask, toggleTask, moveTask, deleteTask, setRecurringDone],
  );

  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>;
}

export function useTasks(): TasksState {
  const ctx = useContext(TasksContext);
  if (!ctx) throw new Error('useTasks must be used inside <TasksProvider>');
  return ctx;
}
