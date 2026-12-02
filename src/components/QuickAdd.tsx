import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { DueDatePicker } from './DueDatePicker';
import { today } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  onAdd: (title: string, dueDate: string | null) => void;
  /** Day new tasks default to (the day being viewed). Defaults to today. */
  defaultDay?: string;
};

/** Text field pinned to the bottom of the list. New tasks default to Today. */
export function QuickAdd({ onAdd, defaultDay }: Props) {
  const theme = useTheme();
  const inputRef = useRef<TextInputInstance>(null);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState<string | null>(defaultDay ?? today());
  const [focused, setFocused] = useState(false);

  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    onAdd(trimmed, dueDate);
    setTitle('');
    // Keep the keyboard up so several tasks can be added in a row.
    inputRef.current?.focus();
  };

  return (
    <View style={[styles.wrap, { backgroundColor: theme.background, borderTopColor: theme.border }]}>
      {(focused || title.length > 0) && <DueDatePicker value={dueDate} onChange={setDueDate} />}
      <View style={[styles.inputRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <TextInput
          ref={inputRef}
          value={title}
          onChangeText={setTitle}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="done"
          placeholder="Add a task…"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
        />
        <Pressable
          onPress={submit}
          disabled={!title.trim()}
          style={[styles.addBtn, { backgroundColor: theme.accent, opacity: title.trim() ? 1 : 0.4 }]}
          accessibilityLabel="Add task"
        >
          <Text style={{ color: theme.accentText, fontSize: 22, lineHeight: 24, fontWeight: '600' }}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: spacing.sm },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
