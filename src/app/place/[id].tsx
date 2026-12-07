import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEvents } from '@/providers/EventsProvider';
import { formatTimeRange, type Occurrence } from '@/lib/events';
import { eventsLabel, isOnMap, mapsUrl, placeHistory, placeUsage } from '@/lib/places';
import { canSearchMaps } from '@/lib/mapsSearch';
import { PlacePicker } from '@/components/PlacePicker';
import { PlacesMap } from '@/components/PlacesMap';
import { peopleByEvent, withNames } from '@/lib/people';
import { today } from '@/lib/dates';
import { EventHistory, longDate } from '@/components/EventHistory';
import { radius, spacing, useTheme } from '@/theme';

/** A place: every event you've had there, newest first, and what's coming up. */
export default function PlaceScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { places, events, exceptions, people, eventPeople, renamePlace, setPlaceMaps } = useEvents();
  const [finding, setFinding] = useState(false);
  const usage = useMemo(() => placeUsage(events, exceptions), [events, exceptions]);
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

  const meta = (o: Occurrence) => {
    const who = (names.get(o.event.id) ?? []).map((p) => p.name);
    return [formatTimeRange(o.start_time, o.end_time), who.length ? withNames(who) : ''].filter(Boolean).join(' · ');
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

      {isOnMap(place) ? (
        <View style={styles.mapBlock}>
          <PlacesMap places={[place]} close style={styles.map} />
          {place.address ? (
            <Text style={[styles.address, { color: theme.text }]} selectable>
              {place.address}
            </Text>
          ) : null}
          <View style={styles.links}>
            <Pressable onPress={() => Linking.openURL(mapsUrl(place))} accessibilityRole="link" hitSlop={8}>
              <Text style={{ color: theme.accent, fontSize: 15 }}>Open in Apple Maps ›</Text>
            </Pressable>
            {canSearchMaps ? (
              <Pressable onPress={() => setFinding(true)} accessibilityRole="button" hitSlop={8}>
                <Text style={{ color: theme.textMuted, fontSize: 15 }}>Wrong place? Change</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : canSearchMaps ? (
        <Pressable
          onPress={() => setFinding(true)}
          style={({ pressed }) => [
            styles.findBtn,
            { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Find on Apple Maps"
        >
          <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Find on Apple Maps</Text>
          <Text style={[styles.hint, { color: theme.textMuted }]}>
            Puts this place on your map. Its name and events stay as they are.
          </Text>
        </Pressable>
      ) : null}

      <PlacePicker
        key={finding ? 'open' : 'closed'}
        visible={finding}
        mode="match"
        initialQuery={place.name}
        current={{ placeId: place.id, name: place.name }}
        places={places}
        usage={usage}
        onCancel={() => setFinding(false)}
        onPick={(choice) => {
          setFinding(false);
          if (choice?.maps) setPlaceMaps(place.id, choice.maps);
        }}
      />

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
  mapBlock: { gap: spacing.sm },
  map: { height: 180 },
  address: { fontSize: 15 },
  links: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  findBtn: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
});
