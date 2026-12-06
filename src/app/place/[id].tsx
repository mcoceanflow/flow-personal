import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEvents } from '@/providers/EventsProvider';
import { formatTimeRange, type Occurrence } from '@/lib/events';
import { eventsLabel, groupByYear, placeHistory } from '@/lib/places';
import { peopleByEvent, withNames } from '@/lib/people';
import { fromDayString, today } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

/** "Sat, Mar 4" (the year is in the section header). */
function shortDate(day: string): string {
  return fromDayString(day).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "March 4, 2019". */
function longDate(day: string): string {
  return fromDayString(day).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
}

/** A place: every event you've had there, newest first, and what's coming up. */
export default function PlaceScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { places, events, exceptions, people, eventPeople, renamePlace } = useEvents();
  const place = places.find((p) => p.id === id);
  const [name, setName] = useState(place?.name ?? '');
  const now = today();
  const { past, upcoming } = useMemo(
    () => (place ? placeHistory(place.id, events, exceptions, now) : { past: [], upcoming: [] }),
    [place, events, exceptions, now],
  );
  const names = useMemo(() => peopleByEvent(eventPeople, people), [eventPeople, people]);

  if (!place) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Stack.Screen options={{ title: 'Place' }} />
        <Text style={{ color: theme.textMuted }}>This place no longer exists.</Text>
      </View>
    );
  }

  const saveName = () => {
    const next = name.trim();
    if (!next) setName(place.name);
    else if (next !== place.name) renamePlace(place.id, next);
  };

  const row = (o: Occurrence) => {
    const who = (names.get(o.event.id) ?? []).map((p) => p.name);
    const time = formatTimeRange(o.start_time, o.end_time);
    return (
      <Pressable
        key={o.key}
        onPress={() => router.push({ pathname: '/event/[id]', params: { id: o.event.id, date: o.originalDate } })}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${o.title}, ${longDate(o.date)}${who.length ? `, ${withNames(who)}` : ''}`}
      >
        <Text style={[styles.date, { color: theme.textMuted }]}>{shortDate(o.date)}</Text>
        <View style={styles.flex}>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {o.title}
          </Text>
          <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
            {[time, who.length ? withNames(who) : ''].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </Pressable>
    );
  };

  const first = past.at(-1);

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: 'Place' }} />

      <View style={styles.headerBlock}>
        <TextInput
          value={name}
          onChangeText={setName}
          onBlur={saveName}
          onSubmitEditing={saveName}
          returnKeyType="done"
          style={[styles.name, { color: theme.text, borderBottomColor: theme.border }]}
          accessibilityLabel="Place name"
        />
        <Text style={[styles.summary, { color: theme.textMuted }]}>
          {past.length
            ? `${eventsLabel(past.length)} here${first ? ` since ${longDate(first.date)}` : ''}`
            : 'Nothing here yet'}
        </Text>
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Tap the name to rename it. Every event here changes with it.
        </Text>
      </View>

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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  headerBlock: { gap: spacing.xs },
  name: { fontSize: 26, fontWeight: '700', paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  summary: { fontSize: 15, marginTop: spacing.xs },
  hint: { fontSize: 12 },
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
