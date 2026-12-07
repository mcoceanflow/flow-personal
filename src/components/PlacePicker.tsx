import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  findMapsMatch,
  isKnownPlace,
  matchPlaces,
  eventsLabel,
  searchNear,
  type Place,
  type PlaceChoice,
} from '@/lib/places';
import { canSearchMaps, searchMaps, type MapsResult } from '@/lib/mapsSearch';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  visible: boolean;
  /** The place already chosen, if any. */
  current: PlaceChoice | null;
  places: Place[];
  usage: Map<string, { count: number; last: string }>;
  /** A place, or null to clear it. */
  onPick: (choice: PlaceChoice | null) => void;
  onCancel: () => void;
  /**
   * 'match': only search Apple Maps, to find where an existing place is ("Find on Apple Maps"),
   * starting from `initialQuery`.
   */
  mode?: 'pick' | 'match';
  initialQuery?: string;
};

/**
 * "Where?": pick a place you've been before, or type a new one. Picking one you've used keeps
 * all its events together, however you'd have typed the name. Remounted each time it opens.
 */
export function PlacePicker({
  visible,
  current,
  places,
  usage,
  onPick,
  onCancel,
  mode = 'pick',
  initialQuery = '',
}: Props) {
  const theme = useTheme();
  const matching = mode === 'match';
  const [query, setQuery] = useState(initialQuery);
  const matches = useMemo(() => (matching ? [] : matchPlaces(places, query, usage)), [matching, places, query, usage]);
  const typed = query.trim();
  const canAdd = !matching && typed.length > 0 && !isKnownPlace(places, typed);

  // Apple Maps results, a moment after you stop typing.
  const [found, setFound] = useState<{ query: string; results: MapsResult[] } | null>(null);
  const near = useMemo(() => searchNear(places, usage), [places, usage]);
  const searchable = visible && canSearchMaps && typed.length >= 2;
  const searching = searchable && found?.query !== typed;
  useEffect(() => {
    if (!searchable) return;
    let live = true;
    const timer = setTimeout(async () => {
      const results = await searchMaps(typed, near);
      if (live) setFound({ query: typed, results });
    }, 350);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [searchable, typed, near]);
  // In "Where?", a Maps result that's already one of your places shows as that place instead.
  const shownIds = new Set(matches.map((p) => p.id));
  // (The last results stay on screen while the next search runs.)
  const mapsRows = (searchable ? (found?.results ?? []) : []).filter((r) => {
    if (matching) return true;
    const same = findMapsMatch(r.maps, r.name, places);
    return !(same && shownIds.has(same.id) && same.maps_id);
  });

  const pickTyped = () => {
    if (!typed || matching) return;
    // Typing a place you already have picks that one.
    const known = places.find((p) => p.name.trim().toLowerCase() === typed.toLowerCase());
    onPick(known ? { placeId: known.id, name: known.name } : { name: typed });
  };

  const row = (key: string, name: string, selected: boolean, onPress: () => void, sub?: string) => (
    <Pressable
      key={key}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={name}
    >
      <View style={styles.flex}>
        <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
        {sub ? <Text style={[styles.sub, { color: theme.textMuted }]}>{sub}</Text> : null}
      </View>
      {selected ? <Text style={{ color: theme.accent, fontSize: 17, fontWeight: '700' }}>✓</Text> : null}
    </Pressable>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onCancel}>
      <SafeAreaView edges={['bottom']} style={[styles.flex, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable onPress={onCancel} hitSlop={12}>
            <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
          </Pressable>
          <Text style={[styles.heading, { color: theme.text }]}>{matching ? 'Find on Apple Maps' : 'Where?'}</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.searchWrap}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={pickTyped}
            placeholder={matching ? 'Search Apple Maps' : canSearchMaps ? 'Search places or Apple Maps' : 'Search or type a place'}
            placeholderTextColor={theme.textMuted}
            autoFocus
            autoCorrect={false}
            returnKeyType="done"
            style={[styles.search, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityLabel={matching ? 'Search Apple Maps' : 'Search places'}
          />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          {canAdd ? row('typed', `Add “${typed}”`, false, pickTyped, 'A new place') : null}

          {matches.length > 0 && (
            <>
              <Text style={[styles.section, { color: theme.textMuted }]}>
                {query.trim() ? 'Places you’ve been' : 'Recent places'}
              </Text>
              {matches.map((p) => {
                const n = usage.get(p.id)?.count ?? 0;
                return row(
                  p.id,
                  p.name,
                  current?.placeId === p.id,
                  () => onPick({ placeId: p.id, name: p.name }),
                  [n ? eventsLabel(n) : '', p.address ?? ''].filter(Boolean).join(' · ') || undefined,
                );
              })}
            </>
          )}

          {searchable && (
            <>
              <View style={styles.sectionRow}>
                <Text style={[styles.section, { color: theme.textMuted }]}>On Apple Maps</Text>
                {searching ? <ActivityIndicator size="small" color={theme.textMuted} style={styles.spinner} /> : null}
              </View>
              {mapsRows.map((m, i) =>
                row(
                  `maps-${i}-${m.maps.maps_id ?? `${m.maps.latitude},${m.maps.longitude}`}`,
                  m.name,
                  false,
                  () => onPick({ name: m.name, maps: m.maps }),
                  m.maps.address ?? undefined,
                ),
              )}
              {!searching && found?.query === typed && !mapsRows.length ? (
                <Text style={[styles.sub, styles.note, { color: theme.textMuted }]}>
                  Nothing found on Apple Maps for “{typed}”.
                </Text>
              ) : null}
            </>
          )}

          {!matching && !places.length && !typed ? (
            <Text style={[styles.sub, styles.note, { color: theme.textMuted }]}>
              Type the name of a place. Next time it’ll be here to pick, so every event there stays together.
            </Text>
          ) : null}

          {current && !matching ? (
            <Pressable onPress={() => onPick(null)} style={styles.clear} accessibilityRole="button">
              <Text style={{ color: theme.danger, fontSize: 16 }}>No place</Text>
            </Pressable>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerSpacer: { width: 52 },
  heading: { fontSize: 17, fontWeight: '600' },
  searchWrap: { padding: spacing.lg, paddingBottom: spacing.sm },
  search: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontSize: 16 },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl * 2 },
  section: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  spinner: { marginTop: spacing.lg, marginBottom: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { fontSize: 16 },
  sub: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  note: { marginTop: spacing.lg },
  clear: { alignItems: 'center', paddingVertical: spacing.lg, marginTop: spacing.md },
});
