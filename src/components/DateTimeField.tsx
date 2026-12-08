import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { formatTime } from '@/lib/events';
import { formatLongDay, fromDayString, toDayString } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  mode: 'date' | 'time';
  /** "YYYY-MM-DD" for a date, "HH:MM" for a time. */
  value: string;
  onChange: (value: string) => void;
  label: string;
};

const pad = (n: number) => String(n).padStart(2, '0');

function toDate(mode: Props['mode'], value: string): Date {
  if (mode === 'date') return fromDayString(value);
  const [h, m] = value.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d;
}

function fromDate(mode: Props['mode'], d: Date): string {
  return mode === 'date' ? toDayString(d) : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * A date or time. On iPhone, the compact native picker (a pill that opens a calendar or time
 * wheel); on Android, a button that opens the system dialog; on the web preview, a text field.
 */
export function DateTimeField({ mode, value, onChange, label }: Props) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);

  if (Platform.OS === 'web') {
    return (
      <TextInput
        value={draft}
        onChangeText={(t) => {
          setDraft(t);
          const ok = mode === 'date' ? /^\d{4}-\d{2}-\d{2}$/.test(t) : /^\d{2}:\d{2}$/.test(t);
          if (ok) onChange(t);
        }}
        accessibilityLabel={label}
        style={[
          styles.pill,
          styles.text,
          { width: mode === 'date' ? 120 : 80, minWidth: 0, color: theme.text, backgroundColor: theme.background },
        ]}
      />
    );
  }

  if (Platform.OS === 'ios') {
    return (
      <DateTimePicker
        value={toDate(mode, value)}
        mode={mode}
        display="compact"
        minuteInterval={mode === 'time' ? 5 : undefined}
        accentColor={theme.accent}
        accessibilityLabel={label}
        onValueChange={(_e, d) => onChange(fromDate(mode, d))}
      />
    );
  }

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.pill, { backgroundColor: theme.background }]}
        accessibilityLabel={label}
      >
        <Text style={[styles.text, { color: theme.text }]}>
          {mode === 'date' ? formatLongDay(value) : formatTime(value)}
        </Text>
      </Pressable>
      {open && (
        <DateTimePicker
          value={toDate(mode, value)}
          mode={mode}
          onValueChange={(_e, d) => {
            setOpen(false);
            onChange(fromDate(mode, d));
          }}
          onDismiss={() => setOpen(false)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: radius.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm - 2, minWidth: 110 },
  text: { fontSize: 16, textAlign: 'center' },
});
