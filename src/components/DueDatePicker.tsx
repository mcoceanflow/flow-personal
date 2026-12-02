import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { fromDayString, nextWeek, today, toDayString, tomorrow } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  value: string | null;
  onChange: (day: string | null) => void;
  /** Show the native calendar picker in addition to the quick chips. */
  showCalendar?: boolean;
};

const QUICK = [
  { label: 'Today', get: today },
  { label: 'Tomorrow', get: tomorrow },
  { label: 'Next week', get: nextWeek },
  { label: 'Someday', get: () => null },
] as const;

export function DueDatePicker({ value, onChange, showCalendar = false }: Props) {
  const theme = useTheme();

  return (
    <View style={{ gap: spacing.md }}>
      <View style={styles.chips}>
        {QUICK.map((q) => {
          const day = q.get();
          const selected = day === value;
          return (
            <Pressable
              key={q.label}
              onPress={() => onChange(day)}
              style={[
                styles.chip,
                {
                  borderColor: selected ? theme.accent : theme.border,
                  backgroundColor: selected ? theme.accent : theme.surface,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text style={{ color: selected ? theme.accentText : theme.text, fontSize: 14 }}>
                {q.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {showCalendar && Platform.OS !== 'web' && (
        <DateTimePicker
          value={value ? fromDayString(value) : new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          accentColor={theme.accent}
          onValueChange={(_e, date) => onChange(toDayString(date))}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm - 2,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
});
