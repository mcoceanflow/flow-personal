export type Task = {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  /** Calendar day as YYYY-MM-DD, or null for "someday". */
  due_date: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskPatch = Partial<Pick<Task, 'title' | 'notes' | 'due_date' | 'completed_at'>>;
