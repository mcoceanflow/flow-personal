import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import type { Task } from '@/lib/types';
import { ReorderRow, useReorderPress } from './Reorder';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  parent: Task;
  subtasks: { task: Task; done: boolean }[];
  onToggle: (sub: Task) => void;
};

/** A parent's steps, shown under it when tapped open. */
export function Subtasks({ parent, subtasks, onToggle }: Props) {
  const theme = useTheme();
  // Steps reorder among themselves (press and hold), like tasks on the day list.
  const items = subtasks.map((s) => ({ id: s.task.id, group: 'steps', task: s.task }));
  const sectionKey = `steps:${parent.id}`;

  return (
    <View style={[styles.panel, { backgroundColor: theme.surface }]}>
      {subtasks.map(({ task, done }, index) => (
        <ReorderRow key={task.id} id={task.id} sectionKey={sectionKey} index={index}>
          <StepRow task={task} done={done} onToggle={onToggle} press={{ sectionKey, index, items }} />
        </ReorderRow>
      ))}
      <Pressable onPress={() => open(parent.id)} hitSlop={8} style={styles.edit}>
        <Text style={{ color: theme.accent, fontSize: 14 }}>Edit task & steps</Text>
      </Pressable>
    </View>
  );
}

const open = (id: string) => router.push({ pathname: '/task/[id]', params: { id } });

type StepRowProps = {
  task: Task;
  done: boolean;
  onToggle: (sub: Task) => void;
  press: { sectionKey: string; index: number; items: { id: string; group: string; task: Task }[] };
};

function StepRow({ task, done, onToggle, press }: StepRowProps) {
  const theme = useTheme();
  const reorder = useReorderPress(task.id, press.sectionKey, press.index, press.items, 0); // steps sit flush
  return (
    <Pressable
      onPress={() => open(task.id)}
      onLongPress={reorder.onLongPress}
      onPressOut={reorder.onPressOut}
      delayLongPress={350}
      style={[styles.row, { backgroundColor: theme.surface }]}
    >
      <Pressable
        onPress={() => {
          if (Platform.OS !== 'web') {
            Haptics.impactAsync(
              done ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Medium,
            );
          }
          onToggle(task);
        }}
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
      <Text
        numberOfLines={2}
        style={[styles.title, { color: done ? theme.textMuted : theme.text }, done && styles.titleDone]}
      >
        {task.title}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginTop: 2,
    marginLeft: spacing.xl,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm, // the floating copy while dragging gets a solid, rounded card
  },
  check: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { fontSize: 12, fontWeight: '700', lineHeight: 14 },
  title: { flex: 1, fontSize: 15 },
  titleDone: { textDecorationLine: 'line-through' },
  edit: { paddingVertical: spacing.sm, alignSelf: 'flex-start' },
});
