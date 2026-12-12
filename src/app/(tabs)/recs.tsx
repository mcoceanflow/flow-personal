import { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useEvents } from '@/providers/EventsProvider';
import { useRecs } from '@/providers/RecsProvider';
import {
  countByKind,
  filterRecs,
  KINDS,
  recLine,
  recsLabel,
  sortRecs,
  summarize,
  type RecSort,
} from '@/lib/recs';
import { radius, spacing, useTheme } from '@/theme';

/**
 * What your people have told you to watch, read, listen to or play. Sorted by how many times
 * it's been recommended, so the next show to start is the one your people talk about most.
 */
export default function RecsScreen() {
  const theme = useTheme();
  const { people } = useEvents();
  const { recs, mentions, loading } = useRecs();
  const [kind, setKind] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const [sort, setSort] = useState<RecSort>('most');
  const [query, setQuery] = useState('');

  const all = useMemo(() => summarize(recs, mentions, people), [recs, mentions, people]);
  const counts = useMemo(() => countByKind(all, finished), [all, finished]);
  const toTry = all.filter((s) => !s.rec.finished_on).length;
  const list = useMemo(
    () => sortRecs(filterRecs(all, { kind, finished, query }), sort),
    [all, kind, finished, query, sort],
  );

  const segment = (on: boolean, label: string, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      style={[styles.segment, on && { backgroundColor: theme.surface, borderColor: theme.border }]}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
    >
      <Text style={{ color: on ? theme.text : theme.textMuted, fontSize: 15, fontWeight: on ? '600' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );

  const chip = (key: string | null, label: string) => {
    const on = kind === key;
    const n = key ? (counts[key] ?? 0) : null;
    return (
      <Pressable
        key={key ?? 'all'}
        onPress={() => setKind(key)}
        style={[
          styles.chip,
          on ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: theme.border },
        ]}
        accessibilityRole="button"
        accessibilityState={{ selected: on }}
        accessibilityLabel={n ? `${label}, ${n}` : label}
      >
        <Text style={{ color: on ? theme.accentText : theme.text, fontSize: 14, fontWeight: on ? '600' : '400' }}>
          {label}
          {n ? <Text style={{ color: on ? theme.accentText : theme.textMuted }}>{`  ${n}`}</Text> : null}
        </Text>
      </Pressable>
    );
  };

  const kindName = KINDS.find((k) => k.key === kind)?.label.toLowerCase();
  const empty = query.trim()
    ? `Nothing matches “${query.trim()}”.`
    : finished
      ? `Nothing ${kindName ? `in ${kindName} ` : ''}finished yet. Open one and tap “I finished it”.`
      : recs.length
        ? `No ${kindName ?? 'recommendations'} to try right now.`
        : 'When someone tells you about a show, a book or a band, tap + to keep it here with their name on it.';

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.top}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: theme.text }]}>Recs</Text>
          <Pressable
            onPress={() => router.push({ pathname: '/rec/[id]', params: { id: 'new', ...(kind ? { kind } : {}) } })}
            hitSlop={8}
            style={[styles.addBtn, { backgroundColor: theme.accent }]}
            accessibilityLabel="Add a recommendation"
          >
            <Text style={{ color: theme.accentText, fontSize: 22, lineHeight: 24, fontWeight: '600' }}>+</Text>
          </Pressable>
        </View>
        <View style={[styles.segments, { backgroundColor: theme.border }]} accessibilityRole="tablist">
          {segment(!finished, toTry ? `To try  ${toTry}` : 'To try', () => setFinished(false))}
          {segment(finished, 'Finished', () => setFinished(true))}
        </View>
      </View>
      <View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          keyboardShouldPersistTaps="handled"
        >
          {chip(null, 'All')}
          {KINDS.map((k) => chip(k.key, k.label))}
        </ScrollView>
      </View>
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search titles or people"
          placeholderTextColor={theme.textMuted}
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
          style={[styles.search, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
          accessibilityLabel="Search recommendations"
        />
        <Pressable
          onPress={() => setSort((s) => (s === 'most' ? 'newest' : 'most'))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={sort === 'most' ? 'Sorted by most recommended. Tap for newest' : 'Sorted by newest. Tap for most recommended'}
        >
          <Text style={{ color: theme.accent, fontSize: 14 }}>{sort === 'most' ? 'Most ↓' : 'Newest ↓'}</Text>
        </Pressable>
      </View>
      <FlatList
        data={list}
        keyExtractor={(s) => s.rec.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListEmptyComponent={loading ? undefined : <Text style={[styles.empty, { color: theme.textMuted }]}>{empty}</Text>}
        renderItem={({ item: s }) => {
          const line = recLine(s, !kind);
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/rec/[id]', params: { id: s.rec.id } })}
              style={({ pressed }) => [styles.row, { borderBottomColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={`${s.rec.title}, ${recsLabel(s.count)}, ${line}`}
            >
              <View
                style={[
                  styles.count,
                  { borderColor: s.count > 1 ? theme.accent : theme.border, backgroundColor: theme.surface },
                ]}
              >
                <Text style={{ color: s.count > 1 ? theme.accent : theme.textMuted, fontSize: 16, fontWeight: '700' }}>
                  {s.count}
                </Text>
              </View>
              <View style={styles.flex}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                  {s.rec.title}
                </Text>
                <Text style={[styles.sub, { color: theme.textMuted }]} numberOfLines={1}>
                  {line}
                </Text>
              </View>
              <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md, paddingBottom: spacing.md },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: 0.3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  segments: { flexDirection: 'row', borderRadius: radius.md, padding: 2 },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 7,
    borderRadius: radius.md - 2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
  },
  chips: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  search: {
    flex: 1,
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
  count: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 17 },
  sub: { fontSize: 13, marginTop: 2 },
  chevron: { fontSize: 22, fontWeight: '300' },
  empty: { fontSize: 15, lineHeight: 21, marginTop: spacing.xl, textAlign: 'center', paddingHorizontal: spacing.lg },
});
