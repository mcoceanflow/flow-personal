import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Recurrence } from '@/lib/recurrence';
import { radius, spacing, useTheme } from '@/theme';

type Choice = 'never' | 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'per_week';

const CHOICES: { key: Choice; label: string }[] = [
  { key: 'never', label: 'Never' },
  { key: 'daily', label: 'Every day' },
  { key: 'weekly', label: 'Every week' },
  { key: 'biweekly', label: 'Every 2 weeks' },
  { key: 'monthly', label: 'Every month' },
  { key: 'per_week', label: 'Days a week' },
];

function choiceOf(r: Recurrence | null | undefined): Choice {
  if (!r) return 'never';
  if (r.kind === 'weekly') return r.every === 2 ? 'biweekly' : 'weekly';
  return r.kind;
}

type Props = {
  value: Recurrence | null | undefined;
  onChange: (next: Recurrence | null) => void;
  /** Leave out "Days a week" (events repeat on set days only). */
  fixedDaysOnly?: boolean;
};

/** Never / every week / every 2 weeks / every month / N days a week (with a 1-7 stepper). */
export function RepeatPicker({ value, onChange, fixedDaysOnly = false }: Props) {
  const theme = useTheme();
  const current = choiceOf(value);
  // "Days a week" goes up to 6; every day is its own option (no weekly count).
  const times = value?.kind === 'per_week' ? Math.min(value.times, 6) : 3;

  const tap = () => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
  };

  const pick = (c: Choice) => {
    tap();
    if (c === 'never') onChange(null);
    else if (c === 'daily') onChange({ kind: 'daily' });
    else if (c === 'weekly') onChange({ kind: 'weekly', every: 1 });
    else if (c === 'biweekly') onChange({ kind: 'weekly', every: 2 });
    else if (c === 'monthly') onChange({ kind: 'monthly' });
    else onChange({ kind: 'per_week', times });
  };

  const step = (n: number) => {
    const next = Math.min(6, Math.max(1, times + n));
    if (next === times) return;
    tap();
    onChange({ kind: 'per_week', times: next });
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        {CHOICES.filter((c) => !fixedDaysOnly || c.key !== 'per_week').map(({ key, label }) => {
          const selected = key === current;
          return (
            <Pressable
              key={key}
              onPress={() => pick(key)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? theme.accent : theme.surface,
                  borderColor: selected ? theme.accent : theme.border,
                },
              ]}
            >
              <Text style={{ color: selected ? theme.accentText : theme.text, fontSize: 15 }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {current === 'per_week' && (
        <View style={[styles.stepper, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Pressable onPress={() => step(-1)} hitSlop={8} style={styles.stepBtn} accessibilityLabel="Fewer days">
            <Text style={[styles.stepText, { color: times > 1 ? theme.accent : theme.border }]}>−</Text>
          </Pressable>
          <Text style={[styles.stepValue, { color: theme.text }]}>
            {`${times} ${times === 1 ? 'day' : 'days'} a week`}
          </Text>
          <Pressable onPress={() => step(1)} hitSlop={8} style={styles.stepBtn} accessibilityLabel="More days">
            <Text style={[styles.stepText, { color: times < 6 ? theme.accent : theme.border }]}>+</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
  },
  stepBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 28, fontWeight: '400' },
  stepValue: { fontSize: 16, fontWeight: '600' },
});
