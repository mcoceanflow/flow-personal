import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTasks } from '@/providers/TasksProvider';
import { DueDatePicker } from '@/components/DueDatePicker';
import { RepeatPicker } from '@/components/RepeatPicker';
import { StepsEditor } from '@/components/StepsEditor';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  HoldSheetWhileDragging,
  ReorderProvider,
  ReorderScrollView,
  type ReorderItem,
} from '@/components/Reorder';
import { positionAfterMove, positionOf, type Task } from '@/lib/types';
import { formatDay, today } from '@/lib/dates';
import { describeRecurrence, type Recurrence } from '@/lib/recurrence';
import { radius, spacing, useTheme } from '@/theme';

export default function TaskDetail() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    tasks,
    addTask,
    updateTask,
    toggleTask,
    setRecurringDone,
    isDoneOn,
    toggleSubtask,
    setParentDone,
    moveTask,
    deleteTask,
  } = useTasks();
  const task = tasks.find((t) => t.id === id);

  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const deleted = useRef(false);

  // Save text edits when leaving the screen (or when the field loses focus).
  const saveText = () => {
    if (!task || deleted.current) return;
    const nextTitle = title.trim();
    const nextNotes = notes.trim() || null;
    const patch: { title?: string; notes?: string | null } = {};
    if (nextTitle && nextTitle !== task.title) patch.title = nextTitle;
    if (nextNotes !== task.notes) patch.notes = nextNotes;
    if (Object.keys(patch).length) updateTask(task.id, patch);
  };
  const saveRef = useRef(saveText);
  useEffect(() => {
    saveRef.current = saveText;
  });
  useEffect(() => () => saveRef.current(), []);

  if (!task) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={{ color: theme.textMuted }}>This task no longer exists.</Text>
      </View>
    );
  }

  const parent = task.parent_id ? tasks.find((t) => t.id === task.parent_id) : undefined;
  const isStep = Boolean(task.parent_id);
  const steps = tasks
    .filter((t) => t.parent_id === task.id)
    .sort((a, b) => positionOf(a) - positionOf(b))
    .map((t) => ({ task: t, done: isDoneOn(t, today()) }));
  const repeating = Boolean(task.recurrence);
  // Repeating tasks (and steps of them) are ticked off for today.
  const done = isDoneOn(task, today());
  const toggle = () => {
    if (isStep) toggleSubtask(task, today());
    else if (steps.length) setParentDone(task, today(), !done);
    else if (repeating) setRecurringDone(task, today(), !done);
    else toggleTask(task);
  };
  const removeStep = (step: Task) => deleteTask(step.id);
  const moveStep = (rows: ReorderItem[], from: number, to: number) => {
    const list = (rows as (ReorderItem & { task: Task })[]).map((r) => r.task);
    const position = positionAfterMove(list, from, to);
    if (position !== null) moveTask(list[from].id, position);
  };

  const setRepeat = (next: Recurrence | null) => {
    // A repeating task needs a start date; use today if it has none.
    const patch: { recurrence: Recurrence | null; due_date?: string; completed_at?: null } = {
      recurrence: next,
    };
    if (next && !task.due_date) patch.due_date = today();
    if (next && task.completed_at) patch.completed_at = null;
    updateTask(task.id, patch);
  };

  const ended = repeating && Boolean(task.ended_on);
  const stopRepeating = () => {
    updateTask(task.id, { ended_on: today() });
    router.back();
  };
  const resume = () => updateTask(task.id, { ended_on: null });
  const endedLabel = (() => {
    if (!task.ended_on) return '';
    const label = formatDay(task.ended_on);
    return label === 'Today' || label === 'Yesterday' ? label.toLowerCase() : `on ${label}`;
  })();

  const confirmDelete = () => {
    const doDelete = () => {
      deleted.current = true;
      deleteTask(task.id);
      router.back();
    };
    if (Platform.OS === 'web') {
      doDelete();
      return;
    }
    if (repeating && !ended) {
      Alert.alert(
        'Delete task?',
        `"${task.title}" and all its past check-ins will be removed. To keep them for stats, stop repeating instead.`,
        [
          { text: 'Stop repeating', onPress: stopRepeating },
          { text: 'Delete with history', style: 'destructive', onPress: doDelete },
          { text: 'Cancel', style: 'cancel' },
        ],
      );
      return;
    }
    const what = repeating
      ? `"${task.title}" and its history will be removed.`
      : `"${task.title}" will be removed.`;
    Alert.alert('Delete task?', what, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: doDelete },
    ]);
  };

  const fieldStyle = [
    styles.field,
    { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text },
  ];

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ReorderProvider onMove={moveStep}>
        <HoldSheetWhileDragging />
        <ReorderScrollView
          style={{ backgroundColor: theme.background }}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <Stack.Screen
            options={{
              headerRight: () => (
                <Pressable onPress={() => router.back()} hitSlop={12}>
                  <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Done</Text>
                </Pressable>
              ),
            }}
          />

          <TextInput
            value={title}
            onChangeText={setTitle}
            onBlur={saveText}
            placeholder="Task"
            placeholderTextColor={theme.textMuted}
            multiline
            style={[fieldStyle, styles.titleField]}
          />

          <TextInput
            value={notes}
            onChangeText={setNotes}
            onBlur={saveText}
            placeholder="Notes"
            placeholderTextColor={theme.textMuted}
            multiline
            style={[fieldStyle, styles.notesField]}
          />

          {isStep ? (
            <Pressable
              onPress={() => parent && router.replace({ pathname: '/task/[id]', params: { id: parent.id } })}
              style={styles.section}
            >
              <Text style={[styles.label, { color: theme.textMuted }]}>Step of</Text>
              <Text style={{ color: theme.accent, fontSize: 16 }}>{parent?.title ?? 'another task'}</Text>
            </Pressable>
          ) : (
            <>
              <View style={styles.section}>
                <Text style={[styles.label, { color: theme.textMuted }]}>
                  Steps
                  {steps.length ? ` · ${steps.filter((s) => s.done).length} of ${steps.length} done` : ''}
                </Text>
                <StepsEditor
                  steps={steps}
                  onToggle={(step) => toggleSubtask(step, today())}
                  onAdd={(title) => addTask(title, null, task.id)}
                  onRemove={removeStep}
                />
              </View>
              <View style={styles.section}>
                <Text style={[styles.label, { color: theme.textMuted }]}>
                  {repeating ? 'Starts' : 'Due'} · {task.due_date ? formatDay(task.due_date) : 'Someday'}
                </Text>
                <DueDatePicker
                  value={task.due_date}
                  onChange={(day) => updateTask(task.id, { due_date: day })}
                  showCalendar
                />
              </View>

              <View style={styles.section}>
                <Text style={[styles.label, { color: theme.textMuted }]}>
                  Repeat{task.recurrence ? ` · ${describeRecurrence(task.recurrence, task.due_date)}` : ''}
                </Text>
                <RepeatPicker value={task.recurrence} onChange={setRepeat} />
              </View>
            </>
          )}

          <Pressable
            onPress={toggle}
            style={[
              styles.button,
              { backgroundColor: done ? theme.surface : theme.accent, borderColor: theme.accent },
            ]}
          >
            <Text style={{ color: done ? theme.accent : theme.accentText, fontWeight: '600', fontSize: 16 }}>
              {repeating
                ? done
                  ? 'Not done today'
                  : 'Mark done for today'
                : done
                  ? 'Mark as not done'
                  : 'Mark as done'}
            </Text>
          </Pressable>

          {repeating && !isStep && (
            <View style={styles.endBlock}>
              {ended ? (
                <>
                  <Text style={[styles.endNote, { color: theme.textMuted }]}>
                    Stopped repeating {endedLabel}. Past check-ins are kept.
                  </Text>
                  <Pressable onPress={resume} style={styles.secondaryBtn}>
                    <Text style={{ color: theme.accent, fontSize: 16 }}>Resume repeating</Text>
                  </Pressable>
                </>
              ) : (
                <Pressable onPress={stopRepeating} style={styles.secondaryBtn}>
                  <Text style={{ color: theme.accent, fontSize: 16 }}>Stop repeating</Text>
                </Pressable>
              )}
            </View>
          )}

          <Pressable onPress={confirmDelete} style={styles.deleteBtn}>
            <Text style={{ color: theme.danger, fontSize: 16 }}>Delete task</Text>
          </Pressable>
        </ReorderScrollView>
      </ReorderProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { padding: spacing.lg, gap: spacing.lg },
  field: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 16,
  },
  titleField: { fontSize: 18, fontWeight: '600' },
  notesField: { minHeight: 100, textAlignVertical: 'top' },
  section: { gap: spacing.sm },
  label: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  button: {
    borderRadius: radius.md,
    borderWidth: 1,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
  },
  deleteBtn: { alignItems: 'center', padding: spacing.md },
  endBlock: { alignItems: 'center', gap: spacing.xs },
  endNote: { fontSize: 14, textAlign: 'center' },
  secondaryBtn: { alignItems: 'center', padding: spacing.sm },
});
