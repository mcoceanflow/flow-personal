import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { fromDayString, toDayString } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  visible: boolean;
  /** The day the picker opens on. */
  initial: string;
  onGo: (day: string) => void;
  onClose: () => void;
};

/**
 * Jump to any date (opened by holding the month name on the Calendar). On iPhone it's the
 * system calendar: tap its "December 2026 ›" heading for year and month wheels, pick a day,
 * then Go. Android uses the system date dialog; the web preview a text field.
 */
export function GoToDate({ visible, initial, onGo, onClose }: Props) {
  const theme = useTheme();
  // Starts from `initial` each time it opens (the Calendar remounts it with a new key).
  const [day, setDay] = useState(initial);

  if (Platform.OS === 'android') {
    return visible ? (
      <DateTimePicker
        value={fromDayString(initial)}
        mode="date"
        onValueChange={(_e, d) => onGo(toDayString(d))}
        onDismiss={onClose}
      />
    ) : null;
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        {/* Swallow taps on the card so they don't close it. */}
        <Pressable style={[styles.card, { backgroundColor: theme.surface }]} onPress={() => {}}>
          <Text style={[styles.heading, { color: theme.text }]}>Go to date</Text>
          {Platform.OS === 'web' ? (
            <TextInput
              value={day}
              onChangeText={setDay}
              accessibilityLabel="Date"
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
            />
          ) : (
            <DateTimePicker
              value={fromDayString(day)}
              mode="date"
              display="inline"
              accentColor={theme.accent}
              onValueChange={(_e, d) => setDay(toDayString(d))}
            />
          )}
          <View style={styles.buttons}>
            <Pressable onPress={onClose} hitSlop={8} style={styles.button}>
              <Text style={{ color: theme.textMuted, fontSize: 16 }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => /^\d{4}-\d{2}-\d{2}$/.test(day) && onGo(day)}
              hitSlop={8}
              style={[styles.button, styles.go, { backgroundColor: theme.accent }]}
              accessibilityLabel="Go"
            >
              <Text style={{ color: theme.accentText, fontSize: 16, fontWeight: '600' }}>Go</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: { borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  heading: { fontSize: 18, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: radius.sm, padding: spacing.md, fontSize: 16 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.md },
  button: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  go: { borderRadius: radius.pill, paddingHorizontal: spacing.lg },
});
