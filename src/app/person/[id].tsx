import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRecs } from '@/providers/RecsProvider';
import { daysLabel, kindLabel, recsFromPerson, summarize } from '@/lib/recs';
import { useEvents } from '@/providers/EventsProvider';
import { formatTimeRange, type Occurrence } from '@/lib/events';
import { eventsLabel } from '@/lib/places';
import { peopleByEvent, personHistory, withNames } from '@/lib/people';
import { today } from '@/lib/dates';
import { EventHistory, longDate } from '@/components/EventHistory';
import { spacing, useTheme } from '@/theme';

/** A person: every event you've been to together, newest first, and what's coming up. */
export default function PersonScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { people, events, exceptions, eventPeople, renamePerson } = useEvents();
  const person = people.find((p) => p.id === id);
  const [name, setName] = useState(person?.name ?? '');
  const now = today();
  const { past, upcoming } = useMemo(
    () => (person ? personHistory(person.id, eventPeople, events, exceptions, now) : { past: [], upcoming: [] }),
    [person, eventPeople, events, exceptions, now],
  );
  const names = useMemo(() => peopleByEvent(eventPeople, people), [eventPeople, people]);
  const { recs, mentions } = useRecs();
  const theirRecs = useMemo(
    () => (person ? recsFromPerson(person.id, summarize(recs, mentions, people)) : []),
    [person, recs, mentions, people],
  );

  if (!person) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Stack.Screen options={{ title: 'Person' }} />
        <Text style={{ color: theme.textMuted }}>This person is no longer in Flow.</Text>
      </View>
    );
  }

  const saveName = () => {
    const next = name.trim();
    if (!next) setName(person.name);
    else if (next !== person.name) renamePerson(person.id, next);
  };

  // Time, where, and who else was there.
  const meta = (o: Occurrence) => {
    const others = (names.get(o.event.id) ?? []).filter((p) => p.id !== person.id).map((p) => p.name);
    return [formatTimeRange(o.start_time, o.end_time), o.location ?? '', others.length ? `also ${withNames(others)}` : '']
      .filter(Boolean)
      .join(' · ');
  };

  const first = past.at(-1);

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: 'Person' }} />

      <View style={styles.headerBlock}>
        <TextInput
          value={name}
          onChangeText={setName}
          onBlur={saveName}
          onSubmitEditing={saveName}
          returnKeyType="done"
          style={[styles.name, { color: theme.text, borderBottomColor: theme.border }]}
          accessibilityLabel="Person's name"
        />
        <Text style={[styles.summary, { color: theme.textMuted }]}>
          {past.length
            ? `${eventsLabel(past.length)} together${first ? ` since ${longDate(first.date)}` : ''}`
            : 'No events together yet'}
        </Text>
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          Tap the name to rename them in Flow. Your iPhone contact stays as it is.
        </Text>
      </View>

      {theirRecs.length ? (
        <View style={styles.recs}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Recommended to you</Text>
          {theirRecs.map(({ summary: s, mine }) => (
            <Pressable
              key={s.rec.id}
              onPress={() => router.push({ pathname: '/rec/[id]', params: { id: s.rec.id } })}
              style={({ pressed }) => [styles.recRow, { borderBottomColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={`${s.rec.title}, ${kindLabel(s.rec.kind)}${s.rec.finished_on ? ', finished' : ''}`}
            >
              <View style={styles.flex}>
                <Text style={[styles.recTitle, { color: theme.text }]} numberOfLines={1}>
                  {s.rec.title}
                  {s.rec.finished_on ? <Text style={{ color: theme.accent }}>  ✓</Text> : null}
                </Text>
                <Text style={[styles.recSub, { color: theme.textMuted }]} numberOfLines={1}>
                  {kindLabel(s.rec.kind)} · {daysLabel(mine.days, now)}
                </Text>
              </View>
              <Text style={{ color: theme.textMuted, fontSize: 20, fontWeight: '300' }}>›</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <EventHistory past={past} upcoming={upcoming} meta={meta} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  headerBlock: { gap: spacing.xs },
  name: { fontSize: 26, fontWeight: '700', paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  summary: { fontSize: 15, marginTop: spacing.xs },
  hint: { fontSize: 12 },
  flex: { flex: 1 },
  recs: { gap: spacing.xs },
  label: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  recTitle: { fontSize: 16 },
  recSub: { fontSize: 13, marginTop: 2 },
});
