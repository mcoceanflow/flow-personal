// Reset the test account (tester@example.com) to a known set of made-up tasks before
// the iPhone simulator tests run. Signs in as that account, so row level security keeps
// it to its own rows: it can never see or change the owner's tasks.
//
// Needs: EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
//        TEST_USER_EMAIL, TEST_USER_PASSWORD (GitHub secrets).
// Dates use this machine's time zone, which the simulator shares.
import { createClient } from '@supabase/supabase-js';

const env = (name) => {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name}`);
  return v;
};

const supabase = createClient(env('EXPO_PUBLIC_SUPABASE_URL'), env('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), {
  auth: { persistSession: false },
});

const pad = (n) => String(n).padStart(2, '0');
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const { data: auth, error: signInError } = await supabase.auth.signInWithPassword({
  email: env('TEST_USER_EMAIL'),
  password: env('TEST_USER_PASSWORD'),
});
if (signInError) throw signInError;
console.log(`Signed in as ${auth.user.email}`);

// Clear everything this account has (steps and check-ins go with their tasks).
const { error: clearError } = await supabase.from('tasks').delete().eq('user_id', auth.user.id);
if (clearError) throw clearError;

const task = (title, position, extra = {}) => ({ title, position, due_date: day(0), ...extra });
const { data: inserted, error: insertError } = await supabase
  .from('tasks')
  .insert([
    task('Practice guitar', 1, { due_date: day(-30), recurrence: { kind: 'per_week', times: 5 } }),
    task('Alpha', 2),
    task('Bravo', 3),
    task('Charlie', 4),
    task('Delta', 5),
    task('Brush teeth', 6, { due_date: day(-30), recurrence: { kind: 'daily' } }),
    // Enough rows that the list scrolls, for the edge auto-scroll test.
    ...Array.from({ length: 12 }, (_, i) => task(`Filler ${pad(i + 1)}`, 7 + i)),
    task('Plan a trip', 30, { due_date: null }),
  ])
  .select('id, title');
if (insertError) throw insertError;

const guitar = inserted.find((t) => t.title === 'Practice guitar');
const { error: stepsError } = await supabase
  .from('tasks')
  .insert(
    ['Scales', 'Equinox', 'Warm-up'].map((title, i) => ({
      title,
      position: i + 1,
      due_date: null,
      parent_id: guitar.id,
    })),
  );
if (stepsError) throw stepsError;

console.log(`Seeded ${inserted.length} tasks and 3 steps for ${day(0)}.`);
