import { useCallback, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Link, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTasks } from '@/providers/TasksProvider';
import { useSettings } from '@/providers/SettingsProvider';
import { TaskRow } from '@/components/TaskRow';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { QuickAdd } from '@/components/QuickAdd';
import { Subtasks } from '@/components/Subtasks';
import { DayOutlook } from '@/components/DayOutlook';
import {
  ReorderHandle,
  ReorderProvider,
  ReorderRow,
  useIsDragging,
  useReorderScroller,
} from '@/components/Reorder';
import { positionAfterMove, type Task } from '@/lib/types';
import { buildDay, type Entry, type Section } from '@/lib/dayView';
import { stepProgress } from '@/lib/steps';
import type { ReorderItem } from '@/components/Reorder';
import { dayFromToday, daysFromToday, formatDay, fromDayString, today } from '@/lib/dates';
import { useSelectedDay } from '@/providers/SelectedDayProvider';
import { spacing, useTheme } from '@/theme';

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

  // Drag finished: place the task halfway between its new neighbours (same date only).
  // Works for day rows and for a parent's steps: both carry their task.
  const onMove = useCallback(
    (rows: ReorderItem[], from: number, to: number) => {
      const items = rows as (ReorderItem & { task: Task })[];
      const position = positionAfterMove(
        items.map((x) => x.task),
        from,
        to,
        items.map((x) => x.group),
      );
      if (position !== null) moveTask(items[from].id, position);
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
  const {
    tasks,
    completions,
    loading,
    error,
    refresh,
    addTask,
    toggleTask,
    setRecurringDone,
    toggleSubtask,
    setParentDone,
    updateTask,
    deleteTask,
  } = useTasks();
  // Parents whose steps are showing.
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggleExpanded = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const dragging = useIsDragging();
  // Lets a held task scroll the list when it's near the top or bottom edge.
  const { attach: attachScroller, listProps: scrollerProps } = useReorderScroller();
  // Re-render when the day rollover setting changes, since it decides which day is "today".
  const { dayRolloverHour } = useSettings().settings;
  const [offset, setOffset] = useState(0); // days from today
  const [flow, setFlow] = useState(false);
  // Day outlook (hold the date): the day's events above the to-dos. Tap the date to hide it.
  const [outlook, setOutlook] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Coming over from the Calendar: show the day picked there (once per pick, so the arrows
  // still work afterwards).
  const { lastPicked } = useSelectedDay();
  const appliedPick = useRef(0);
  useFocusEffect(
    useCallback(() => {
      const picked = lastPicked();
      if (!picked || picked.seq === appliedPick.current) return;
      appliedPick.current = picked.seq;
      setFlow(false);
      setOffset(daysFromToday(picked.day));
    }, [lastPicked]),
  );

  // Recomputed each render, so the app follows the real date when reopened the next day.
  const day = flow ? today() : dayFromToday(offset);
  const isToday = day === today();

  // The rollover changes which completions count for `day`, so it's a dependency too.
  const sections = useMemo(
    () => buildDay(tasks, completions, day, flow),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, completions, day, flow, dayRolloverHour],
  );
  const doneCount = useMemo(() => sections.find((s) => s.key === 'done')?.data.length ?? 0, [sections]);

  // Repeating tasks are ticked off for the day being viewed; one-off tasks complete outright.
  const doneIds = useMemo(
    () => new Set(sections.flatMap((s) => s.data.filter((e) => e.done).map((e) => e.id))),
    [sections],
  );
  const parentIds = useMemo(
    () => new Set(tasks.filter((t) => t.parent_id).map((t) => t.parent_id!)),
    [tasks],
  );
  const onToggle = useCallback(
    (task: Task) => {
      // A parent's own checkbox only shows once it's done: unticking reopens it and its steps.
      if (parentIds.has(task.id)) setParentDone(task, day, !doneIds.has(task.id));
      else if (task.recurrence) setRecurringDone(task, day, !doneIds.has(task.id));
      else toggleTask(task, day);
    },
    [toggleTask, setRecurringDone, setParentDone, parentIds, day, doneIds],
  );
  const onToggleSub = useCallback((sub: Task) => toggleSubtask(sub, day), [toggleSubtask, day]);

  // Swiping away a repeating task that has check-ins asks first, so history isn't lost by accident.
  const withHistory = useMemo(() => new Set(completions.map((c) => c.task_id)), [completions]);
  const askBeforeDelete = useCallback(
    (task: Task) => {
      if (!task.recurrence) return undefined;
      const ids = [task.id, ...tasks.filter((t) => t.parent_id === task.id).map((t) => t.id)];
      if (!ids.some((id) => withHistory.has(id))) return undefined;
      return () =>
        new Promise<'delete' | 'keep'>((resolve) => {
          Alert.alert(
            `"${task.title}" has history`,
            'Stop repeating keeps your past check-ins for stats. Deleting removes the task and its history.',
            [
              {
                text: 'Stop repeating',
                onPress: () => {
                  updateTask(task.id, { ended_on: today() });
                  resolve('keep');
                },
              },
              { text: 'Delete with history', style: 'destructive', onPress: () => resolve('delete') },
              { text: 'Cancel', style: 'cancel', onPress: () => resolve('keep') },
            ],
            { cancelable: true, onDismiss: () => resolve('keep') },
          );
        });
    },
    [tasks, withHistory, updateTask],
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  const toggleFlow = () => {
    tap();
    // With the outlook showing, a tap just hides it (like leaving a mode).
    if (outlook) {
      setOutlook(false);
      return;
    }
    setFlow((f) => !f);
    setOffset(0);
  };
  const showOutlook = () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setOutlook(true);
  };
  const step = (n: number) => {
    tap();
    setOffset((o) => o + n);
  };

  const { title, subtitle } = dayTitle(day);

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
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
              onLongPress={showOutlook}
              delayLongPress={400}
              style={styles.titleWrap}
              accessibilityRole="button"
              accessibilityLabel={
                outlook
                  ? `${flow ? 'Flow mode' : title}, with events. Tap to hide events`
                  : flow
                    ? 'Flow mode. Tap to show everything, hold to see events'
                    : `${title}. Tap for Flow mode, hold to see events`
              }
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
            ref={attachScroller}
            {...scrollerProps}
            style={styles.flex}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            scrollEnabled={!dragging}
            // While a task is held, the list must not grab the finger to scroll instead.
            canCancelContentTouches={!dragging}
            sections={sections}
            keyExtractor={(t) => t.id}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={styles.listContent}
            ListHeaderComponent={outlook ? <DayOutlook day={day} /> : undefined}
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
                  entry={item}
                  index={index}
                  section={section}
                  onToggle={onToggle}
                  onToggleSub={onToggleSub}
                  onDelete={deleteTask}
                  expanded={expanded.has(item.id)}
                  onExpand={toggleExpanded}
                  askBeforeDelete={askBeforeDelete}
                />
              ) : (
                <EntryBlock
                  entry={item}
                  onToggle={onToggle}
                  onToggleSub={onToggleSub}
                  onDelete={deleteTask}
                  expanded={expanded.has(item.id)}
                  onExpand={toggleExpanded}
                  askBeforeDelete={askBeforeDelete}
                />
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

type EntryBlockProps = {
  entry: Entry;
  onToggle: (task: Task) => void;
  onToggleSub: (sub: Task) => void;
  onDelete: (id: string) => void;
  expanded: boolean;
  onExpand: (id: string) => void;
  /** For repeating tasks with history: asks before a swipe deletes them. */
  askBeforeDelete?: (task: Task) => (() => Promise<'delete' | 'keep'>) | undefined;
  /** Wraps the task row (not its steps) in a press-and-hold drag handle. */
  wrapHandle?: (row: ReactElement) => ReactElement;
};

/** A task row, plus its steps underneath when it's a parent that's been tapped open. */
function EntryBlock({
  entry,
  onToggle,
  onToggleSub,
  onDelete,
  expanded,
  onExpand,
  askBeforeDelete,
  wrapHandle,
}: EntryBlockProps) {
  const subs = entry.subtasks;
  const isParent = subs.length > 0;
  const progress = isParent ? stepProgress(subs) : undefined;
  const row = (
    <View>
      <SwipeToDelete
        label={entry.task.title}
        onDelete={() => onDelete(entry.id)}
        confirm={askBeforeDelete?.(entry.task)}
      >
        <TaskRow
          task={entry.task}
          done={entry.done}
          meta={entry.meta}
          metaTone={entry.metaTone}
          onToggle={onToggle}
          progress={progress}
          expanded={expanded}
          onPress={isParent ? () => onExpand(entry.id) : undefined}
        />
      </SwipeToDelete>
    </View>
  );
  return (
    <View>
      {wrapHandle ? wrapHandle(row) : row}
      {isParent && expanded && <Subtasks parent={entry.task} subtasks={subs} onToggle={onToggleSub} />}
    </View>
  );
}

type ReorderableTaskProps = Omit<EntryBlockProps, 'wrapHandle'> & {
  index: number;
  section: Section;
};

function ReorderableTask({ index, section, ...block }: ReorderableTaskProps) {
  const id = block.entry.id;
  return (
    <ReorderRow id={id} sectionKey={section.key} index={index}>
      <EntryBlock
        {...block}
        wrapHandle={(row) => (
          <ReorderHandle id={id} sectionKey={section.key} index={index} items={section.data}>
            {row}
          </ReorderHandle>
        )}
      />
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
