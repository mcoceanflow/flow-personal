import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEvents } from '@/providers/EventsProvider';
import { useRecs } from '@/providers/RecsProvider';
import { PeoplePicker } from '@/components/PeoplePicker';
import { today } from '@/lib/dates';
import type { PersonChoice } from '@/lib/people';
import {
  countLine,
  daysLabel,
  findSame,
  kindLabel,
  KINDS,
  namesList,
  recsLabel,
  shortDay,
  summarize,
} from '@/lib/recs';
import { radius, spacing, useTheme } from '@/theme';

/**
 * Add a recommendation (`id` = "new", optional `kind`), or look at one: who recommended it and
 * when, "+" when someone recommends it again, and once you've finished it, who to talk it over with.
 */
export default function RecScreen() {
  const theme = useTheme();
  const { id, kind: kindParam } = useLocalSearchParams<{ id: string; kind?: string }>();
  const { people } = useEvents();
  const { recs, mentions, addRec, updateRec, deleteRec, addMentions, removeMentions } = useRecs();
  const isNew = id === 'new';
  const rec = isNew ? undefined : recs.find((r) => r.id === id);
  const summary = useMemo(
    () => (rec ? summarize([rec], mentions, people)[0] : undefined),
    [rec, mentions, people],
  );

  const [title, setTitle] = useState(rec?.title ?? '');
  const [kind, setKind] = useState<string>(rec?.kind ?? kindParam ?? KINDS[0].key);
  const [notes, setNotes] = useState(rec?.notes ?? '');
  const [who, setWho] = useState<PersonChoice[]>([]);
  const [picking, setPicking] = useState(false);
  const now = today();

  // Adding something you already have counts these people on it instead of making a second one.
  const same = isNew ? findSame(recs, kind, title) : undefined;
  const sameSummary = useMemo(
    () => (same ? summarize([same], mentions, people)[0] : undefined),
    [same, mentions, people],
  );

  if (!isNew && (!rec || !summary)) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Stack.Screen options={{ title: 'Recommendation' }} />
        <Text style={{ color: theme.textMuted }}>This recommendation is no longer in Flow.</Text>
      </View>
    );
  }

  const canAdd = title.trim().length > 0;
  const add = async () => {
    if (!canAdd) return;
    if (same) {
      router.replace({ pathname: '/rec/[id]', params: { id: same.id } });
      if (who.length) addMentions(same.id, who);
      return;
    }
    router.back();
    addRec({ kind, title, notes }, who);
  };

  const saveTitle = () => {
    if (!rec) return;
    const next = title.trim();
    if (!next) setTitle(rec.title);
    else if (next !== rec.title) updateRec(rec.id, { title: next });
  };
  const saveNotes = () => {
    if (!rec) return;
    const next = notes.trim() || null;
    if (next !== rec.notes) updateRec(rec.id, { notes: next });
  };
  const pickKind = (k: string) => {
    setKind(k);
    if (rec && k !== rec.kind) updateRec(rec.id, { kind: k });
  };

  const remove = () => {
    if (!rec) return;
    const doDelete = () => {
      router.back();
      deleteRec(rec.id);
    };
    if (Platform.OS === 'web') return doDelete();
    Alert.alert('Delete recommendation?', `“${rec.title}” and who recommended it will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: doDelete },
    ]);
  };

  const field = [styles.field, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }];
  const label = (text: string) => <Text style={[styles.label, { color: theme.textMuted }]}>{text}</Text>;
  const finished = rec?.finished_on ?? null;
  const recommenders = summary?.recommenders ?? [];

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{
          title: isNew ? 'New rec' : kindLabel(kind),
          headerLeft: isNew
            ? () => (
                <Pressable onPress={() => router.back()} hitSlop={12}>
                  <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
                </Pressable>
              )
            : undefined,
          headerRight: () =>
            isNew ? (
              <Pressable onPress={add} disabled={!canAdd} hitSlop={12} accessibilityLabel="Add">
                <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600', opacity: canAdd ? 1 : 0.4 }}>
                  Add
                </Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Done">
                <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Done</Text>
              </Pressable>
            ),
        }}
      />

      <TextInput
        value={title}
        onChangeText={setTitle}
        onBlur={saveTitle}
        onSubmitEditing={saveTitle}
        placeholder="Title"
        placeholderTextColor={theme.textMuted}
        autoFocus={isNew}
        returnKeyType="done"
        style={[field, styles.titleField]}
        accessibilityLabel="Title"
      />

      <View style={styles.kinds}>
        {KINDS.map((k) => {
          const on = kind === k.key;
          return (
            <Pressable
              key={k.key}
              onPress={() => pickKind(k.key)}
              style={[
                styles.chip,
                on ? { backgroundColor: theme.accent, borderColor: theme.accent } : { borderColor: theme.border },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={k.one}
            >
              <Text style={{ color: on ? theme.accentText : theme.text, fontSize: 14, fontWeight: on ? '600' : '400' }}>
                {k.one}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {isNew ? (
        <>
          <Pressable
            onPress={() => setPicking(true)}
            style={[styles.peopleRow, { backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityRole="button"
            accessibilityLabel={who.length ? `Recommended by ${who.map((c) => c.name).join(', ')}. Tap to change` : 'Who recommended it?'}
          >
            <Text style={[styles.rowLabel, { color: theme.text }]}>From</Text>
            <Text style={[styles.peopleText, { color: who.length ? theme.text : theme.textMuted }]} numberOfLines={2}>
              {who.length ? who.map((c) => c.name).join(', ') : 'Who recommended it?'}
            </Text>
          </Pressable>
          {same && sameSummary ? (
            <Text style={[styles.hint, { color: theme.textMuted, marginTop: -spacing.sm }]} testID="already-have">
              You already have “{same.title}” ({recsLabel(sameSummary.count)}
              {sameSummary.recommenders.length
                ? ` from ${namesList(sameSummary.recommenders.map((r) => r.person.name))}`
                : ''}
              ). Adding counts {who.length ? 'these people' : 'it'} there instead.
            </Text>
          ) : null}
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Notes (where to watch it, why they loved it…)"
            placeholderTextColor={theme.textMuted}
            multiline
            style={[field, styles.notesField]}
            accessibilityLabel="Notes"
          />
        </>
      ) : (
        <>
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              {label('Recommended by')}
              <Text style={[styles.countLine, { color: theme.textMuted }]}>{summary ? countLine(summary) : ''}</Text>
            </View>
            {recommenders.length ? (
              <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                {recommenders.map((r, i) => (
                  <View
                    key={r.person.id}
                    style={[
                      styles.personRow,
                      i < recommenders.length - 1 && {
                        borderBottomColor: theme.border,
                        borderBottomWidth: StyleSheet.hairlineWidth,
                      },
                    ]}
                  >
                    <Pressable
                      style={styles.flex}
                      onPress={() => router.push({ pathname: '/person/[id]', params: { id: r.person.id } })}
                      accessibilityRole="link"
                      accessibilityLabel={`${r.person.name}, ${daysLabel(r.days, now)}`}
                    >
                      <Text style={[styles.personName, { color: theme.text }]} numberOfLines={1}>
                        {r.person.name} <Text style={{ color: theme.textMuted }}>›</Text>
                      </Text>
                      <Text style={[styles.sub, { color: theme.textMuted }]}>{daysLabel(r.days, now)}</Text>
                    </Pressable>
                    <View style={[styles.stepper, { borderColor: theme.border }]}>
                      <Pressable
                        onPress={() => removeMentions([r.mentionIds.at(-1)!])}
                        hitSlop={6}
                        style={styles.stepBtn}
                        accessibilityRole="button"
                        accessibilityLabel={r.count > 1 ? `One less from ${r.person.name}` : `Remove ${r.person.name}`}
                      >
                        <Text style={[styles.stepText, { color: theme.accent }]}>−</Text>
                      </Pressable>
                      <Text style={[styles.stepCount, { color: theme.text }]}>{r.count}</Text>
                      <Pressable
                        onPress={() => addMentions(rec!.id, [{ personId: r.person.id, name: r.person.name }])}
                        hitSlop={6}
                        style={styles.stepBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`${r.person.name} recommended it again`}
                      >
                        <Text style={[styles.stepText, { color: theme.accent }]}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            <Pressable onPress={() => setPicking(true)} hitSlop={8} accessibilityRole="button" style={styles.adder}>
              <Text style={{ color: theme.accent, fontSize: 15 }}>
                {recommenders.length ? '+ Someone else recommended it' : '+ Who recommended it?'}
              </Text>
            </Pressable>
            {recommenders.length ? (
              <Text style={[styles.hint, { color: theme.textMuted }]}>
                Tap + when someone recommends it again; it moves up your list.
              </Text>
            ) : null}
          </View>

          {finished ? (
            <View style={[styles.card, styles.finishedCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <Text style={[styles.finishedTitle, { color: theme.text }]}>
                Finished {shortDay(finished, now.slice(0, 4))} ✓
              </Text>
              {recommenders.length ? (
                <>
                  <Text style={[styles.hint, { color: theme.textMuted }]}>Talk it over with the people who recommended it:</Text>
                  <View style={styles.links}>
                    {recommenders.map((r) => (
                      <Pressable
                        key={r.person.id}
                        onPress={() => router.push({ pathname: '/person/[id]', params: { id: r.person.id } })}
                        hitSlop={6}
                        accessibilityRole="link"
                      >
                        <Text style={{ color: theme.accent, fontSize: 15 }}>{r.person.name} ›</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
              <Pressable onPress={() => updateRec(rec!.id, { finished_on: null })} hitSlop={8} accessibilityRole="button">
                <Text style={{ color: theme.textMuted, fontSize: 14 }}>Not finished after all</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              onPress={() => updateRec(rec!.id, { finished_on: now })}
              style={[styles.finishBtn, { backgroundColor: theme.accent }]}
              accessibilityRole="button"
              accessibilityLabel="I finished it"
            >
              <Text style={{ color: theme.accentText, fontSize: 16, fontWeight: '600' }}>I finished it</Text>
            </Pressable>
          )}

          <TextInput
            value={notes}
            onChangeText={setNotes}
            onBlur={saveNotes}
            placeholder={finished ? 'What did you think?' : 'Notes'}
            placeholderTextColor={theme.textMuted}
            multiline
            style={[field, styles.notesField]}
            accessibilityLabel="Notes"
          />

          <Pressable onPress={remove} style={styles.deleteBtn}>
            <Text style={{ color: theme.danger, fontSize: 16 }}>Delete recommendation</Text>
          </Pressable>
        </>
      )}

      <PeoplePicker
        key={picking ? 'open' : 'closed'}
        visible={picking}
        title="Who recommended it?"
        initial={isNew ? who : []}
        people={people}
        onCancel={() => setPicking(false)}
        onDone={(choices) => {
          setPicking(false);
          if (isNew) setWho(choices);
          else if (rec) addMentions(rec.id, choices);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  container: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xl * 2 },
  field: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 16,
  },
  titleField: { fontSize: 18, fontWeight: '600' },
  notesField: { minHeight: 100, textAlignVertical: 'top' },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6 },
  peopleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowLabel: { fontSize: 16 },
  peopleText: { flex: 1, fontSize: 16, textAlign: 'right' },
  section: { gap: spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  label: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  countLine: { fontSize: 13 },
  card: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.lg },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  personName: { fontSize: 16 },
  sub: { fontSize: 13, marginTop: 2 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
  },
  stepBtn: { width: 34, height: 32, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 20, fontWeight: '500', lineHeight: 22 },
  stepCount: { minWidth: 18, textAlign: 'center', fontSize: 16, fontWeight: '600' },
  adder: { paddingHorizontal: spacing.xs },
  hint: { fontSize: 13, lineHeight: 18 },
  finishBtn: { alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.md },
  finishedCard: { paddingVertical: spacing.md, gap: spacing.sm },
  finishedTitle: { fontSize: 16, fontWeight: '600' },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xs },
  deleteBtn: { alignItems: 'center', padding: spacing.md },
});
