import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { monthGrid } from '@/lib/events';
import { fromDayString } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const CELL_HEIGHT = 40;

type Props = {
  /** Any day in the month to show. */
  month: string;
  selected: string;
  today: string;
  /** Days with at least one event (they get a dot). */
  busy: Set<string>;
  onSelect: (day: string) => void;
};

/**
 * Month at a glance: a dot under every day with something on, a ring on the selected day
 * (it follows the list below as you scroll), and today's number in the accent color.
 */
function MonthGridBase({ month, selected, today, busy, onSelect }: Props) {
  const theme = useTheme();
  const shownMonth = fromDayString(month).getMonth();
  const weeks = monthGrid(month);

  return (
    <View>
      <View style={styles.row}>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} style={[styles.weekday, { color: theme.textMuted }]}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]} style={styles.row}>
          {week.map((day) => {
            const date = fromDayString(day);
            const inMonth = date.getMonth() === shownMonth;
            const isSelected = day === selected;
            const isToday = day === today;
            const hasEvents = busy.has(day);
            const label = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
            return (
              <Pressable
                key={day}
                onPress={() => onSelect(day)}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityLabel={`${label}${hasEvents ? ', has events' : ''}`}
                aria-selected={isSelected}
                testID={`day-${day}`}
              >
                <View
                  style={[
                    styles.circle,
                    isSelected && { borderColor: theme.accent, backgroundColor: isToday ? theme.accent : 'transparent' },
                  ]}
                >
                  <Text
                    style={[
                      styles.num,
                      {
                        color: isSelected && isToday ? theme.accentText : isToday ? theme.accent : theme.text,
                        opacity: inMonth ? 1 : 0.35,
                        fontWeight: isToday || isSelected ? '700' : '400',
                      },
                    ]}
                  >
                    {date.getDate()}
                  </Text>
                </View>
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: hasEvents ? theme.accent : 'transparent', opacity: inMonth ? 1 : 0.35 },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export const MonthGrid = memo(MonthGridBase);

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', paddingBottom: spacing.xs },
  cell: { flex: 1, height: CELL_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  circle: {
    width: 32,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  num: { fontSize: 16 },
  dot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 1 },
});
