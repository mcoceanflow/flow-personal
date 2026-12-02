import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Link, Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTasks } from '@/providers/TasksProvider';
import { TaskRow } from '@/components/TaskRow';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { QuickAdd } from '@/components/QuickAdd';
import type { Task } from '@/lib/types';
import { toDayString, today } from '@/lib/dates';
import { spacing, useTheme } from '@/theme';

type Section = { key: string; title: string; data: Task[]; tone?: 'overdue' };

const byDueThenCreated = (a: Task, b: Task) =>
  (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.created_at.localeCompare(b.created_at);

function groupTasks(tasks: Task[], showCompleted: boolean): Section[] {
  const t = today();
  const overdue: Task[] = [];
  const dueToday: Task[] = [];
  const upcoming: Task[] = [];
  const someday: Task[] = [];
  const done: Task[] = [];

  for (const task of tasks) {
    if (task.completed_at) done.push(task);
    else if (!task.due_date) someday.push(task);
    else if (task.due_date < t) overdue.push(task);
    else if (task.due_date === t) dueToday.push(task);
    else upcoming.push(task);
  }

  // Completed tasks: most recent first, and only the last week so the list stays light.
  const weekAgo = Date.now() - 7 * 86_400_000;
  const recentDone = done
    .filter((d) => new Date(d.completed_at!).getTime() >= weekAgo)
    .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!));

  const sections: Section[] = [
    { key: 'overdue', title: 'Overdue', data: overdue.sort(byDueThenCreated), tone: 'overdue' },
    { key: 'today', title: 'Today', data: dueToday.sort(byDueThenCreated) },
    { key: 'upcoming', title: 'Upcoming', data: upcoming.sort(byDueThenCreated) },
    { key: 'someday', title: 'Someday', data: someday.sort(byDueThenCreated) },
  ];
  if (showCompleted) sections.push({ key: 'done', title: 'Completed (last 7 days)', data: recentDone });

  // Always show Today (even empty) so there's a calm "nothing due" state; hide other empty sections.
  return sections.filter((s) => s.data.length > 0 || s.key === 'today');
}

export default function Home() {
  const theme = useTheme();
  const headerHeight = useHeaderHeight();
  const { tasks, loading, error, refresh, addTask, toggleTask, deleteTask } = useTasks();
  const [showCompleted, setShowCompleted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const sections = useMemo(() => groupTasks(tasks, showCompleted), [tasks, showCompleted]);
  const doneToday = useMemo(
    () => tasks.filter((t) => t.completed_at && toDayString(new Date(t.completed_at)) === today()).length,
    [tasks],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  return (
    <SafeAreaView edges={['bottom']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings" asChild>
              <Pressable hitSlop={12} accessibilityLabel="Settings">
                <Text style={{ color: theme.accent, fontSize: 16 }}>Settings</Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={headerHeight}
      >
        {error && (
          <Text style={[styles.error, { color: theme.danger }]} onPress={refresh}>
            {error} — tap to retry
          </Text>
        )}

        {loading ? (
          <View style={[styles.flex, styles.center]}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : (
          <SectionList
            style={styles.flex}
            contentInsetAdjustmentBehavior="automatic"
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            sections={sections}
            keyExtractor={(t) => t.id}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            renderSectionHeader={({ section }) => (
              <Text
                style={[
                  styles.sectionTitle,
                  { color: section.tone === 'overdue' ? theme.overdue : theme.textMuted },
                ]}
              >
                {section.title}
                {section.data.length > 0 ? `  ${section.data.length}` : ''}
              </Text>
            )}
            renderSectionFooter={({ section }) =>
              section.key === 'today' && section.data.length === 0 ? (
                <Text style={[styles.empty, { color: theme.textMuted }]}>
                  {doneToday > 0
                    ? `Nothing left for today. You finished ${doneToday} — nice work. 🌿`
                    : 'Nothing due today. Add something below, or just breathe. 🌿'}
                </Text>
              ) : null
            }
            renderItem={({ item }) => (
              <SwipeToDelete label={item.title} onDelete={() => deleteTask(item.id)}>
                <TaskRow task={item} onToggle={toggleTask} />
              </SwipeToDelete>
            )}
            ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
            ListFooterComponent={
              <Pressable onPress={() => setShowCompleted((v) => !v)} style={styles.toggleDone} hitSlop={8}>
                <Text style={{ color: theme.accent }}>
                  {showCompleted ? 'Hide completed' : 'Show completed'}
                </Text>
              </Pressable>
            }
          />
        )}

        <QuickAdd onAdd={addTask} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  listContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  empty: { fontSize: 15, paddingVertical: spacing.sm, lineHeight: 21 },
  toggleDone: { alignSelf: 'center', marginTop: spacing.xl, padding: spacing.sm },
  error: { padding: spacing.md, textAlign: 'center' },
});
