import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { monthGrid } from '@/lib/events';
import { fromDayString } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const CELL_HEIGHT = 40;

type Props = {
  /** Any day in the month to show. */
  month: string;
  selected: string;
  today: string;
  /** Days with at least one event (they get a dot). */
  busy: Set<string>;
  /** Days inside an event lasting several days, and whether the band joins the day before/after. */
  bands?: Map<string, { prev: boolean; next: boolean }>;
  onSelect: (day: string) => void;
};

/**
 * Month at a glance: a dot under every day with something on, a ring on the selected day
 * (it follows the list below as you scroll), and today's number in the accent color. Days of
 * an event lasting several days (a trip) are joined by a band through their dots.
 */
function MonthGridBase({ month, selected, today, busy, bands, onSelect }: Props) {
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
            const band = bands?.get(day);
            const label = date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
            return (
              <Pressable
                key={day}
                onPress={() => onSelect(day)}
                style={styles.cell}
                accessibilityRole="button"
                accessibilityLabel={`${label}${band ? ', busy all day' : hasEvents ? ', has events' : ''}`}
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
                <View style={styles.dotRow}>
                  {band ? (
                    <View
                      testID={`band-${day}`}
                      style={[
                        styles.band,
                        {
                          backgroundColor: theme.accent,
                          opacity: inMonth ? 0.45 : 0.2,
                          left: band.prev ? 0 : '50%',
                          right: band.next ? 0 : '50%',
                        },
                      ]}
                    />
                  ) : null}
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: hasEvents ? theme.accent : 'transparent', opacity: inMonth ? 1 : 0.35 },
                    ]}
                  />
                </View>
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
  dotRow: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', height: 5, marginTop: 1 },
  band: { position: 'absolute', top: 1, height: 3 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
