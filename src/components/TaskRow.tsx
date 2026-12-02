import { memo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { Task } from '@/lib/types';
import { formatDay, today } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  task: Task;
  onToggle: (task: Task) => void;
  /** The day the list is showing; the due date is only shown when it's a different day. */
  viewDay?: string;
  /** Press and hold (used to pick the row up for reordering). */
  onLongPress?: () => void;
  onPressOut?: () => void;
};

function TaskRowBase({ task, onToggle, viewDay, onLongPress, onPressOut }: Props) {
  const theme = useTheme();
  const done = Boolean(task.completed_at);
  const overdue = !done && task.due_date !== null && task.due_date < today();
  const showDue = task.due_date !== null && task.due_date !== viewDay;

  const toggle = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(done ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
    }
    onToggle(task);
  };

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/task/[id]', params: { id: task.id } })}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.surface, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Pressable
        onPress={toggle}
        hitSlop={12}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={done ? `Mark "${task.title}" not done` : `Complete "${task.title}"`}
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

      <View style={styles.body}>
        <Text
          numberOfLines={2}
          style={[
            styles.title,
            { color: done ? theme.textMuted : theme.text },
            done && styles.titleDone,
          ]}
        >
          {task.title}
        </Text>
        {(showDue || task.notes) && !done ? (
          <Text numberOfLines={1} style={[styles.meta, { color: overdue ? theme.overdue : theme.textMuted }]}>
            {[showDue && task.due_date ? formatDay(task.due_date) : null, task.notes ? '📝' : null]
              .filter(Boolean)
              .join('  ·  ')}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export const TaskRow = memo(TaskRowBase);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { fontSize: 14, fontWeight: '700', lineHeight: 16 },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 16 },
  titleDone: { textDecorationLine: 'line-through' },
  meta: { fontSize: 13 },
});
