import { memo } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { Task } from '@/lib/types';
import { ProgressPie } from './ProgressPie';
import { useTapUnlessDragged } from './Reorder';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  task: Task;
  /** Ticked off (for repeating tasks: on the day being viewed). */
  done: boolean;
  /** Small line under the title, e.g. "Yesterday · 📝" or "↻ 2 of 5 this week". */
  meta: string | null;
  metaTone?: 'muted' | 'overdue';
  onToggle: (task: Task) => void;
  /** For parents: share of subtasks done (0-1). Shows a pie instead of the checkbox. */
  progress?: number;
  /** For parents: subtasks are showing (draws the chevron open). */
  expanded?: boolean;
  /** Replaces the default tap (opening the task screen); parents use it to show subtasks. */
  onPress?: () => void;
  /** Press and hold (used to pick the row up for reordering). */
  onLongPress?: () => void;
  onPressOut?: () => void;
};

function TaskRowBase({
  task,
  done,
  meta,
  metaTone = 'muted',
  onToggle,
  progress,
  expanded,
  onPress,
  onLongPress,
  onPressOut,
}: Props) {
  const theme = useTheme();
  const isParent = progress !== undefined;
  const open = () => router.push({ pathname: '/task/[id]', params: { id: task.id } });
  const handlePress = useTapUnlessDragged(onPress ?? open);

  const toggle = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(done ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium);
    }
    onToggle(task);
  };

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={onLongPress}
      onPressOut={onPressOut}
      delayLongPress={350}
      style={({ pressed }) => [styles.row, { backgroundColor: theme.surface, opacity: pressed ? 0.7 : 1 }]}
    >
      {isParent && !done ? (
        <Pressable
          onPress={handlePress}
          hitSlop={12}
          accessibilityLabel={`${task.title}: ${Math.round((progress ?? 0) * 100)}% done. Show steps`}
        >
          <ProgressPie progress={progress ?? 0} />
        </Pressable>
      ) : (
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
      )}

      <View style={styles.body}>
        <Text
          numberOfLines={2}
          style={[styles.title, { color: done ? theme.textMuted : theme.text }, done && styles.titleDone]}
        >
          {task.title}
        </Text>
        {meta ? (
          <Text
            numberOfLines={1}
            style={[styles.meta, { color: metaTone === 'overdue' ? theme.overdue : theme.textMuted }]}
          >
            {meta}
          </Text>
        ) : null}
      </View>
      {isParent && (
        // One glyph, flipped when closed, so open and closed match in size and position.
        <View style={styles.chevronBox}>
          <Text
            style={[
              styles.chevron,
              { color: theme.textMuted, transform: [{ rotate: expanded ? '0deg' : '180deg' }] },
            ]}
          >
            ⌃
          </Text>
        </View>
      )}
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
  chevronBox: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
  chevron: { fontSize: 18, lineHeight: 22, textAlign: 'center' },
});
