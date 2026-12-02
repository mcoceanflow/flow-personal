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
import type { Task, TaskPatch } from '@/lib/types';
import { useAuth } from './AuthProvider';

type TasksState = {
  tasks: Task[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  addTask: (title: string, dueDate: string | null) => Promise<void>;
  updateTask: (id: string, patch: TaskPatch) => Promise<void>;
  toggleTask: (task: Task) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tasksRef = useRef<Task[]>(tasks);
  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  const fetchTasks = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('tasks')
      .select('*')
      .order('created_at', { ascending: true });
    return { data: (data ?? []) as Task[], error: err?.message ?? null };
  }, []);

  const applyResult = useCallback((result: { data: Task[]; error: string | null }) => {
    if (result.error) {
      setError(result.error);
    } else {
      setError(null);
      setTasks(result.data);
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
    (task: Task) =>
      updateTask(task.id, { completed_at: task.completed_at ? null : new Date().toISOString() }),
    [updateTask],
  );

  const deleteTask = useCallback(
    (id: string) =>
      withRollback(
        (prev) => prev.filter((t) => t.id !== id),
        () => supabase.from('tasks').delete().eq('id', id),
      ),
    [withRollback],
  );

  const value = useMemo(
    () => ({ tasks, loading, error, refresh, addTask, updateTask, toggleTask, deleteTask }),
    [tasks, loading, error, refresh, addTask, updateTask, toggleTask, deleteTask],
  );

  return <TasksContext.Provider value={value}>{children}</TasksContext.Provider>;
}

export function useTasks(): TasksState {
  const ctx = useContext(TasksContext);
  if (!ctx) throw new Error('useTasks must be used inside <TasksProvider>');
  return ctx;
}
