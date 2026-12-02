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
import { Link } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTasks } from '@/providers/TasksProvider';
import { useSettings } from '@/providers/SettingsProvider';
import { TaskRow } from '@/components/TaskRow';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { QuickAdd } from '@/components/QuickAdd';
import {
  ReorderCell,
  ReorderProvider,
  ReorderRow,
  useIsDragging,
  useReorderPress,
} from '@/components/Reorder';
import { positionOf, type Task } from '@/lib/types';
import { dayFromToday, dayOf, formatDay, fromDayString, today } from '@/lib/dates';
import { spacing, useTheme } from '@/theme';

type Section = {
  key: string;
  title: string;
  data: Task[];
  /** Open tasks can be pressed-and-held to reorder; the Done list is ordered by time. */
  reorderable: boolean;
  /** Message shown when the section is empty (only sections with one are kept when empty). */
  empty?: string;
};

const byPosition = (a: Task, b: Task) => positionOf(a) - positionOf(b);
const byDueThenPosition = (a: Task, b: Task) =>
  (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || byPosition(a, b);
/** Done list: most recently finished at the top. */
const byCompletion = (a: Task, b: Task) => b.completed_at!.localeCompare(a.completed_at!);

/**
 * Builds the list for the one day being viewed (never several days at once).
 * - Today: today's tasks (anything overdue rolls forward to the top, marked in orange),
 *   then undated Someday tasks, then what got done today.
 * - Flow mode: just today's unfinished tasks.
 * - An earlier day: what was still open by then, plus what got done that day.
 * - A later day: what's due that day.
 */
function groupTasks(tasks: Task[], day: string, flow: boolean): Section[] {
  const t = today();
  const open = tasks.filter((task) => !task.completed_at);
  const done = tasks
    .filter((task) => task.completed_at && dayOf(task.completed_at) === day)
    .sort(byCompletion);
  const doneSection: Section = { key: 'done', title: 'Done', data: done, reorderable: false };

  let sections: Section[];
  if (flow || day === t) {
    sections = [
      {
        key: 'day',
        title: '',
        data: open.filter((x) => x.due_date !== null && x.due_date <= t).sort(byDueThenPosition),
        reorderable: true,
        empty: flow ? 'All done for today. 🌿' : undefined, // otherwise the message depends on the done count
      },
    ];
    if (!flow) {
      sections.push(
        {
          key: 'someday',
          title: 'Someday',
          data: open.filter((x) => !x.due_date).sort(byPosition),
          reorderable: true,
        },
        doneSection,
      );
    }
  } else if (day < t) {
    sections = [
      {
        key: 'day',
        title: '',
        data: open.filter((x) => x.due_date !== null && x.due_date <= day).sort(byDueThenPosition),
        reorderable: true,
        empty: 'Nothing was left open on this day.',
      },
      doneSection,
    ];
  } else {
    sections = [
      {
        key: 'day',
        title: '',
        data: open.filter((x) => x.due_date === day).sort(byPosition),
        reorderable: true,
        empty: 'Nothing planned for this day yet.',
      },
      doneSection,
    ];
  }

  // Keep the day's own list even when empty (for its calm message); hide other empty sections.
  return sections.filter((s) => s.data.length > 0 || s.key === 'day');
}

/** Header: the date is the title ("Wed, Dec 2"), with "Today" / "Yesterday" / "Tomorrow" under it. */
function dayTitle(day: string): { title: string; subtitle: string } {
  const date = fromDayString(day);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  const title = date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const rel = formatDay(day);
  const subtitle =
    rel === 'Today' || rel === 'Yesterday' || rel === 'Tomorrow'
      ? rel
      : date.toLocaleDateString(undefined, { weekday: 'long' });
  return { title, subtitle };
}

function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

export default function Home() {
  const { moveTask } = useTasks();

  // Drag finished: place the task halfway between its new neighbours (same due date only).
  const onMove = useCallback(
    (items: Task[], from: number, to: number) => {
      const moved = items[from];
      const rest = items.filter((_, i) => i !== from);
      rest.splice(to, 0, moved);
      const sameDay = (x: Task | undefined) => (x && x.due_date === moved.due_date ? x : undefined);
      const before = sameDay(rest[to - 1]);
      const after = sameDay(rest[to + 1]);
      let position: number;
      if (before && after) position = (positionOf(before) + positionOf(after)) / 2;
      else if (before) position = positionOf(before) + 1;
      else if (after) position = positionOf(after) - 1;
      else return;
      moveTask(moved.id, position);
    },
    [moveTask],
  );

  return (
    <ReorderProvider onMove={onMove}>
      <DayScreen />
    </ReorderProvider>
  );
}

function DayScreen() {
  const theme = useTheme();
  const { tasks, loading, error, refresh, addTask, toggleTask, deleteTask } = useTasks();
  const dragging = useIsDragging();
  // Re-render when the day rollover setting changes, since it decides which day is "today".
  const { dayRolloverHour } = useSettings().settings;
  const [offset, setOffset] = useState(0); // days from today
  const [flow, setFlow] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Recomputed each render, so the app follows the real date when reopened the next day.
  const day = flow ? today() : dayFromToday(offset);
  const isToday = day === today();

  // eslint-disable-next-line react-hooks/exhaustive-deps -- rollover changes which completions count for `day`
  const sections = useMemo(() => groupTasks(tasks, day, flow), [tasks, day, flow, dayRolloverHour]);
  const doneCount = useMemo(() => sections.find((s) => s.key === 'done')?.data.length ?? 0, [sections]);

  const onToggle = useCallback((task: Task) => toggleTask(task, day), [toggleTask, day]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  const toggleFlow = () => {
    tap();
    setFlow((f) => !f);
    setOffset(0);
  };
  const step = (n: number) => {
    tap();
    setOffset((o) => o + n);
  };

  const { title, subtitle } = dayTitle(day);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.topBar}>
          <View style={styles.topActions}>
            {!flow && !isToday ? (
              <Pressable onPress={() => setOffset(0)} hitSlop={12} accessibilityLabel="Back to today">
                <Text style={{ color: theme.accent, fontSize: 16 }}>Today</Text>
              </Pressable>
            ) : (
              <View />
            )}
            {!flow && (
              <Link href="/settings" asChild>
                <Pressable hitSlop={12} accessibilityLabel="Settings">
                  <Text style={{ color: theme.accent, fontSize: 16 }}>Settings</Text>
                </Pressable>
              </Link>
            )}
          </View>

          <View style={styles.titleRow}>
            <Pressable
              onPress={toggleFlow}
              style={styles.titleWrap}
              accessibilityRole="button"
              accessibilityLabel={flow ? 'Flow mode. Tap to show everything' : `${title}. Tap for Flow mode`}
            >
              <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
                {flow ? 'Flow' : title}
              </Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]} numberOfLines={1}>
                {flow ? 'Just what’s left today' : subtitle}
              </Text>
            </Pressable>
            {!flow && (
              <View style={styles.arrows}>
                <Pressable
                  onPress={() => step(-1)}
                  hitSlop={10}
                  style={styles.arrow}
                  accessibilityLabel="Previous day"
                >
                  <Text style={[styles.arrowText, { color: theme.accent }]}>‹</Text>
                </Pressable>
                <Pressable
                  onPress={() => step(1)}
                  hitSlop={10}
                  style={styles.arrow}
                  accessibilityLabel="Next day"
                >
                  <Text style={[styles.arrowText, { color: theme.accent }]}>›</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>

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
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            scrollEnabled={!dragging}
            // While a task is held, the list must not grab the finger to scroll instead.
            canCancelContentTouches={!dragging}
            sections={sections}
            keyExtractor={(t) => t.id}
            CellRendererComponent={ReorderCell}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            renderSectionHeader={({ section }) =>
              section.title ? (
                <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>
                  {section.title}
                  {section.data.length > 0 ? `  ${section.data.length}` : ''}
                </Text>
              ) : (
                <View style={{ height: spacing.md }} />
              )
            }
            renderSectionFooter={({ section }) => {
              if (section.data.length > 0) return null;
              const message =
                section.empty ??
                (doneCount > 0
                  ? `Nothing left for today. You finished ${doneCount} — nice work. 🌿`
                  : 'Nothing due today. Add something below, or just breathe. 🌿');
              return <Text style={[styles.empty, { color: theme.textMuted }]}>{message}</Text>;
            }}
            renderItem={({ item, index, section }) =>
              section.reorderable ? (
                <ReorderableTask
                  task={item}
                  index={index}
                  section={section}
                  onToggle={onToggle}
                  onDelete={deleteTask}
                  viewDay={day}
                />
              ) : (
                <SwipeToDelete label={item.title} onDelete={() => deleteTask(item.id)}>
                  <TaskRow task={item} onToggle={onToggle} viewDay={day} />
                </SwipeToDelete>
              )
            }
            ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
          />
        )}

        <QuickAdd key={day} onAdd={addTask} defaultDay={day} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type ReorderableTaskProps = {
  task: Task;
  index: number;
  section: Section;
  onToggle: (task: Task) => void;
  onDelete: (id: string) => void;
  viewDay: string;
};

function ReorderableTask({ task, index, section, onToggle, onDelete, viewDay }: ReorderableTaskProps) {
  const press = useReorderPress(task.id, section.key, index, section.data);
  return (
    <ReorderRow id={task.id} sectionKey={section.key} index={index}>
      <SwipeToDelete label={task.title} onDelete={() => onDelete(task.id)}>
        <TaskRow
          task={task}
          onToggle={onToggle}
          viewDay={viewDay}
          onLongPress={press.onLongPress}
          onPressOut={press.onPressOut}
        />
      </SwipeToDelete>
    </ReorderRow>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  topBar: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  topActions: { flexDirection: 'row', justifyContent: 'space-between', minHeight: 22 },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.xs },
  titleWrap: { flex: 1 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: 0.3 },
  subtitle: { fontSize: 15, marginTop: 2 },
  arrows: { flexDirection: 'row', gap: spacing.xs },
  arrow: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 34, lineHeight: 38, fontWeight: '300' },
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
  error: { padding: spacing.md, textAlign: 'center' },
});
