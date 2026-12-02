import { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTasks } from '@/providers/TasksProvider';
import { DueDatePicker } from '@/components/DueDatePicker';
import { formatDay } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

export default function TaskDetail() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { tasks, updateTask, toggleTask, deleteTask } = useTasks();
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

  const done = Boolean(task.completed_at);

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
    Alert.alert('Delete task?', `"${task.title}" will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: doDelete },
    ]);
  };

  const fieldStyle = [styles.field, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }];

  return (
    <ScrollView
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

      <View style={styles.section}>
        <Text style={[styles.label, { color: theme.textMuted }]}>
          Due · {task.due_date ? formatDay(task.due_date) : 'Someday'}
        </Text>
        <DueDatePicker
          value={task.due_date}
          onChange={(day) => updateTask(task.id, { due_date: day })}
          showCalendar
        />
      </View>

      <Pressable
        onPress={() => toggleTask(task)}
        style={[styles.button, { backgroundColor: done ? theme.surface : theme.accent, borderColor: theme.accent }]}
      >
        <Text style={{ color: done ? theme.accent : theme.accentText, fontWeight: '600', fontSize: 16 }}>
          {done ? 'Mark as not done' : 'Mark as done'}
        </Text>
      </Pressable>

      <Pressable onPress={confirmDelete} style={styles.deleteBtn}>
        <Text style={{ color: theme.danger, fontSize: 16 }}>Delete task</Text>
      </Pressable>
    </ScrollView>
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
});
