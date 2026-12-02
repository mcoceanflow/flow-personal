import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import type { Task } from '@/lib/types';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  steps: { task: Task; done: boolean }[];
  onToggle: (step: Task) => void;
  onAdd: (title: string) => void;
  onRemove: (step: Task) => void;
};

/** The "Steps" list on a task's screen: tick, open, remove, and add subtasks. */
export function StepsEditor({ steps, onToggle, onAdd, onRemove }: Props) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');

  const submit = () => {
    const title = draft.trim();
    if (!title) return;
    onAdd(title);
    setDraft(''); // keep the keyboard up so several steps can be added in a row
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      {steps.map(({ task, done }) => (
        <View key={task.id} style={[styles.row, { borderBottomColor: theme.border }]}>
          <Pressable
            onPress={() => onToggle(task)}
            hitSlop={10}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
            style={[
              styles.check,
              {
                borderColor: done ? theme.accent : theme.textMuted,
                backgroundColor: done ? theme.accent : 'transparent',
              },
            ]}
          >
            {done && <Text style={[styles.checkMark, { color: theme.accentText }]}>✓</Text>}
          </Pressable>
          <Pressable
            style={styles.titleWrap}
            onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
          >
            <Text
              numberOfLines={2}
              style={[styles.title, { color: done ? theme.textMuted : theme.text }, done && styles.titleDone]}
            >
              {task.title}
            </Text>
          </Pressable>
          <Pressable onPress={() => onRemove(task)} hitSlop={10} accessibilityLabel={`Remove "${task.title}"`}>
            <Text style={[styles.remove, { color: theme.textMuted }]}>✕</Text>
          </Pressable>
        </View>
      ))}
      <TextInput
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={submit}
        submitBehavior="submit"
        returnKeyType="done"
        placeholder={steps.length ? 'Add another step…' : 'Add a step…'}
        placeholderTextColor={theme.textMuted}
        style={[styles.input, { color: theme.text }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  check: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  checkMark: { fontSize: 12, fontWeight: '700', lineHeight: 14 },
  titleWrap: { flex: 1 },
  title: { fontSize: 16 },
  titleDone: { textDecorationLine: 'line-through' },
  remove: { fontSize: 15, paddingHorizontal: spacing.xs },
  input: { fontSize: 16, paddingVertical: spacing.md },
});
