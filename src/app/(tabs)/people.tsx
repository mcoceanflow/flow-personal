import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEvents } from '@/providers/EventsProvider';
import { directory, filterEntries, type DirectoryEntry } from '@/lib/directory';
import { eventsLabel, isOnMap } from '@/lib/places';
import { PlacesMap } from '@/components/PlacesMap';
import { fromDayString, today } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

type Kind = 'people' | 'places';

/** "Nov 6, 2026". */
function mediumDate(day: string): string {
  return fromDayString(day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** "12 events · last Nov 6, 2026", "Next Dec 15, 2026", "No events yet". */
function summary(e: DirectoryEntry<unknown>): string {
  if (e.last) return `${eventsLabel(e.count)} · last ${mediumDate(e.last)}`;
  if (e.next) return `Next ${mediumDate(e.next)}`;
  return 'No events yet';
}

/** Everyone and everywhere in Flow, most recent first. Tap one for every event together / there. */
export default function PeopleAndPlacesScreen() {
  const theme = useTheme();
  const { people, places, eventPeople, events, exceptions, loading } = useEvents();
  const [kind, setKind] = useState<Kind>('people');
  const [query, setQuery] = useState('');
  const [showMap, setShowMap] = useState(false);
  const mapped = useMemo(() => places.filter(isOnMap), [places]);
  const onMapView = kind === 'places' && showMap;
  const now = today();
  const all = useMemo(
    () => directory(people, places, eventPeople, events, exceptions, now),
    [people, places, eventPeople, events, exceptions, now],
  );
  const list = filterEntries<{ id: string; name: string }>(kind === 'people' ? all.people : all.places, query);

  const open = (id: string) =>
    router.push(
      kind === 'people' ? { pathname: '/person/[id]', params: { id } } : { pathname: '/place/[id]', params: { id } },
    );

  const tab = (k: Kind, label: string) => {
    const on = kind === k;
    return (
      <Pressable
        onPress={() => {
          if (k === kind) return;
          setKind(k);
          setQuery(''); // a search for a person means nothing in places
        }}
        style={[styles.segment, on && { backgroundColor: theme.surface, borderColor: theme.border }]}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        accessibilityLabel={label}
      >
        <Text
          style={{
            color: on ? theme.text : theme.textMuted,
            fontSize: 15,
            fontWeight: on ? '600' : '400',
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  const empty = query.trim()
    ? `No ${kind} match “${query.trim()}”.`
    : kind === 'people'
      ? 'Add who was there on an event, and they’ll show up here.'
      : 'Add where an event was, and the place will show up here.';

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.top}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: theme.text }]}>{kind === 'people' ? 'People' : 'Places'}</Text>
          {kind === 'places' ? (
            <Pressable
              onPress={() => setShowMap((m) => !m)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={showMap ? 'Show as a list' : 'Show on a map'}
            >
              <Text style={{ color: theme.accent, fontSize: 16 }}>{showMap ? 'List' : 'Map'}</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={[styles.segments, { backgroundColor: theme.border }]} accessibilityRole="tablist">
          {tab('people', 'People')}
          {tab('places', 'Places')}
        </View>
        {onMapView ? null : (
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={kind === 'people' ? 'Search people' : 'Search places'}
            placeholderTextColor={theme.textMuted}
            autoCorrect={false}
            clearButtonMode="while-editing"
            returnKeyType="search"
            style={[
              styles.search,
              {
                color: theme.text,
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
            accessibilityLabel={kind === 'people' ? 'Search people' : 'Search places'}
          />
        )}
      </View>
      {onMapView ? (
        <View style={styles.mapArea}>
          {mapped.length ? (
            <PlacesMap
              places={mapped}
              onOpen={(id) => router.push({ pathname: '/place/[id]', params: { id } })}
              style={styles.flex}
            />
          ) : null}
          <Text style={[styles.mapNote, { color: theme.textMuted }]}>
            {mapped.length === places.length && places.length
              ? `All ${places.length} places are on the map. Tap a pin to see it.`
              : `${mapped.length} of ${places.length} ${places.length === 1 ? 'place is' : 'places are'} on the map. ` +
                'To add one, open it and tap “Find on Apple Maps”. Places you pick from Apple Maps go on it by themselves.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={list}
          keyExtractor={(e) => e.item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            loading ? undefined : <Text style={[styles.empty, { color: theme.textMuted }]}>{empty}</Text>
          }
          renderItem={({ item: e }) => (
            <Pressable
              onPress={() => open(e.item.id)}
              style={({ pressed }) => [styles.row, { borderBottomColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={`${e.item.name}, ${summary(e)}`}
            >
              <View style={styles.flex}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                  {e.item.name}
                </Text>
                <Text style={[styles.sub, { color: theme.textMuted }]}>{summary(e)}</Text>
              </View>
              <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
    paddingBottom: spacing.sm,
  },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: 0.3 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mapArea: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  mapNote: { fontSize: 13, lineHeight: 18 },
  segments: { flexDirection: 'row', borderRadius: radius.md, padding: 2 },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: radius.md - 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  search: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 16,
  },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl * 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { fontSize: 17 },
  sub: { fontSize: 13, marginTop: 2 },
  chevron: { fontSize: 22, fontWeight: '300' },
  empty: {
    fontSize: 15,
    lineHeight: 21,
    marginTop: spacing.xl,
    textAlign: 'center',
  },
});
