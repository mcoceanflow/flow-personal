import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Occurrence } from '@/lib/events';
import { eventsLabel, groupByYear } from '@/lib/places';
import { fromDayString } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

/** "Sat, Mar 4" (the year is in the section header). */
function shortDate(day: string): string {
  return fromDayString(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "March 4, 2019". */
export function longDate(day: string): string {
  return fromDayString(day).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
}

type Props = {
  past: Occurrence[];
  upcoming: Occurrence[];
  /** The grey line under each title ("7:00 PM · with Sam"). */
  meta: (o: Occurrence) => string;
};

/** "Coming up", then past events grouped by year, newest first. Tap one to open it. */
export function EventHistory({ past, upcoming, meta }: Props) {
  const theme = useTheme();

  const row = (o: Occurrence) => {
    const sub = meta(o);
    return (
      <Pressable
        key={o.key}
        onPress={() => router.push({ pathname: '/event/[id]', params: { id: o.event.id, date: o.originalDate } })}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${o.title}, ${longDate(o.date)}${sub ? `, ${sub}` : ''}`}
      >
        <Text style={[styles.date, { color: theme.textMuted }]}>{shortDate(o.date)}</Text>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {o.title}
          </Text>
          {sub ? (
            <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={2}>
              {sub}
            </Text>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <>
      {upcoming.length > 0 && (
        <View style={styles.section}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Coming up</Text>
          {upcoming.map(row)}
        </View>
      )}
      {groupByYear(past).map(([year, list]) => (
        <View key={year} style={styles.section}>
          <Text style={[styles.label, { color: theme.textMuted }]}>
            {year} · {eventsLabel(list.length)}
          </Text>
          {list.map(row)}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.sm },
  label: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
  },
  date: { width: 84, fontSize: 13, fontVariant: ['tabular-nums'] },
  title: { fontSize: 16, fontWeight: '500' },
  meta: { fontSize: 13, marginTop: 2 },
});
