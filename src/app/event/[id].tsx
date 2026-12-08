import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEvents, type NewEvent } from '@/providers/EventsProvider';
import { DateTimeField } from '@/components/DateTimeField';
import { RepeatPicker } from '@/components/RepeatPicker';
import { askScope } from '@/components/askScope';
import { PeoplePicker } from '@/components/PeoplePicker';
import { PlacePicker } from '@/components/PlacePicker';
import { placeUsage, type PlaceChoice } from '@/lib/places';
import { choiceKey, peopleByEvent, type PersonChoice } from '@/lib/people';
import {
  addMinutes,
  daysBetween,
  formatDayRange,
  maxSpan,
  occurrenceOf,
  shiftDay,
  tripsDuring,
  type EventRecurrence,
} from '@/lib/events';
import { describeRecurrence, type Recurrence } from '@/lib/recurrence';
import { today } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

/** Default start for a new timed event: the next whole hour (6 PM if that's past 10 PM). */
function nextHour(): string {
  const h = new Date().getHours() + 1;
  return `${String(h > 22 ? 18 : h).padStart(2, '0')}:00`;
}

/**
 * Add or edit an event. `id` is "new" or the event's id; `date` is the day to add it on, or for
 * an existing event, the day the occurrence being edited was originally scheduled.
 */
export default function EventScreen() {
  const theme = useTheme();
  const { id, date: dateParam } = useLocalSearchParams<{ id: string; date?: string }>();
  const {
    events,
    exceptions,
    people,
    eventPeople,
    addEvent,
    updateEvent,
    deleteEvent,
    changeOccurrence,
    cancelOccurrence,
    changeFuture,
    deleteFuture,
    setEventPeople,
    places,
    ensurePlace,
  } = useEvents();
  const isNew = id === 'new';
  const event = isNew ? undefined : events.find((e) => e.id === id);
  const occ = useMemo(
    () => (event ? occurrenceOf(event, exceptions, dateParam ?? event.start_date) : null),
    // Only on open: the form keeps its own copy while you edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event?.id],
  );

  const [title, setTitle] = useState(occ?.title ?? '');
  // Where it was: a place in Flow (or a new name, added when you save).
  const [place, setPlace] = useState<PlaceChoice | null>(() =>
    occ?.location ? (occ.place_id ? { placeId: occ.place_id, name: occ.location } : { name: occ.location }) : null,
  );
  const [pickingPlace, setPickingPlace] = useState(false);
  const usage = useMemo(() => placeUsage(events, exceptions), [events, exceptions]);
  const [notes, setNotes] = useState(occ?.notes ?? '');
  const [date, setDate] = useState(occ?.date ?? dateParam ?? today());
  // The last day, for an event that lasts several days (a trip); the same as `date` otherwise.
  const [endDate, setEndDate] = useState(occ?.end_date ?? occ?.date ?? dateParam ?? today());
  // A new event is just a day; "Add end date" and "Add time" are there when it needs them.
  const [hasEnd, setHasEnd] = useState(occ ? occ.end_date > occ.date : false);
  const multiDay = hasEnd && endDate > date;
  // A heads-up when this falls during a trip, so a dentist visit doesn't land in Mexico.
  const during = useMemo(
    () => tripsDuring(events, exceptions, date, multiDay ? endDate : date, event?.id),
    [events, exceptions, date, endDate, multiDay, event?.id],
  );
  const [allDay, setAllDay] = useState(occ ? !occ.start_time : true);
  const [start, setStart] = useState(occ?.start_time ?? nextHour());
  const [end, setEnd] = useState(occ?.end_time ?? addMinutes(occ?.start_time ?? nextHour(), 60));
  const [repeat, setRepeat] = useState<EventRecurrence | null>(event?.recurrence ?? null);
  // Who was there (many people per event). For a repeating event they're shared by every one.
  const startPeople = useMemo<PersonChoice[]>(
    () =>
      event ? (peopleByEvent(eventPeople, people).get(event.id) ?? []).map((p) => ({ personId: p.id, name: p.name })) : [],
    // Only on open, like the other fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [event?.id],
  );
  const [who, setWho] = useState<PersonChoice[]>(startPeople);
  const [picking, setPicking] = useState(false);

  if (!isNew && (!event || !occ)) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <Stack.Screen options={{ title: 'Event' }} />
        <Text style={{ color: theme.textMuted }}>This event no longer exists.</Text>
      </View>
    );
  }

  const fields = {
    title: title.trim(),
    date,
    end_date: multiDay ? endDate : date,
    start_time: allDay ? null : start,
    end_time: allDay ? null : end,
    location: place?.name.trim() || null,
    place_id: place?.placeId ?? null,
    notes: notes.trim() || null,
  };
  const asEvent: NewEvent = {
    title: fields.title,
    start_date: date,
    end_date: multiDay ? endDate : null,
    start_time: fields.start_time,
    end_time: fields.end_time,
    location: fields.location,
    place_id: fields.place_id,
    notes: fields.notes,
    recurrence: repeat,
  };
  /** The fields with the place's id, adding the place to Flow first if it's new. */
  const withPlace = async () => {
    const place_id = place && (!place.placeId || place.maps) ? await ensurePlace(place) : fields.place_id;
    return { fields: { ...fields, place_id }, asEvent: { ...asEvent, place_id } };
  };
  // A repeating event can't last so long that it runs into the next time it repeats.
  const span = multiDay ? daysBetween(date, endDate) : 0;
  const tooLong = span > maxSpan(repeat);
  const canSave = fields.title.length > 0 && !tooLong;

  const changedOccurrence =
    occ &&
    (fields.title !== occ.title ||
      fields.date !== occ.date ||
      fields.end_date !== occ.end_date ||
      fields.start_time !== occ.start_time ||
      fields.end_time !== occ.end_time ||
      fields.location !== occ.location ||
      (fields.place_id ?? null) !== (occ.place_id ?? null) ||
      fields.notes !== occ.notes);
  const changedRepeat = JSON.stringify(repeat) !== JSON.stringify(event?.recurrence ?? null);
  // A person newly linked to a phone contact counts as a change too, so the link gets saved.
  const whoKey = (list: PersonChoice[]) => list.map((c) => `${choiceKey(c)}${c.contactId ? `+${c.contactId}` : ''}`).join();
  // People already saved on this event (and still picked) link to their page.
  const savedPeople = who.filter((c) => c.personId && startPeople.some((s) => s.personId === c.personId));
  const changedPeople = whoKey(who) !== whoKey(startPeople);
  const savePeople = (eventId: string | null) => {
    if (eventId && (changedPeople || who.length)) setEventPeople(eventId, who);
  };

  const save = async () => {
    if (!canSave) return;
    if (isNew) {
      router.back();
      const p = await withPlace();
      if (who.length) savePeople(await addEvent(p.asEvent));
      else addEvent(p.asEvent);
      return;
    }
    if (!event || !occ) return;
    if (!event.recurrence) {
      router.back();
      updateEvent(event.id, (await withPlace()).asEvent);
      if (changedPeople) savePeople(event.id);
      return;
    }
    if (!changedOccurrence && !changedRepeat) {
      // Only the people changed: they belong to the whole series, so no question to ask.
      if (changedPeople) savePeople(event.id);
      router.back();
      return;
    }
    // Changing how it repeats only makes sense from here on.
    const scope = changedRepeat ? 'future' : await askScope('save', occ.title);
    if (!scope) return;
    router.back();
    const p = await withPlace();
    if (scope === 'one') {
      changeOccurrence(occ, p.fields);
      if (changedPeople) savePeople(event.id);
    } else {
      // The series carrying on from here gets the people (a new series starts with them).
      savePeople(await changeFuture(occ, p.asEvent));
    }
  };

  const remove = async () => {
    if (!event || !occ) return;
    if (event.recurrence) {
      const scope = await askScope('delete', occ.title);
      if (!scope) return;
      if (scope === 'one') cancelOccurrence(occ);
      else deleteFuture(occ);
      router.back();
      return;
    }
    const doDelete = () => {
      deleteEvent(event.id);
      router.back();
    };
    if (Platform.OS === 'web') return doDelete();
    Alert.alert('Delete event?', `"${occ.title}" will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: doDelete },
    ]);
  };

  const onStart = (t: string) => {
    setStart(t);
    // Over several days the end stays put; otherwise keep the same length when the start
    // moves, as the iPhone Calendar does.
    if (multiDay) return;
    const [sh, sm] = start.split(':').map(Number);
    const [eh, em] = end.split(':').map(Number);
    const length = Math.max(0, eh * 60 + em - (sh * 60 + sm));
    setEnd(addMinutes(t, length || 60));
  };
  const onEnd = (t: string) => setEnd(!multiDay && t < start ? start : t);
  // Moving the first day moves the last one with it, keeping the length (like the iPhone).
  const onStartDate = (d: string) => {
    setDate(d);
    setEndDate(shiftDay(d, span));
  };
  const addTime = () => {
    const t = nextHour();
    setStart(t);
    setEnd(multiDay ? t : addMinutes(t, 60));
    setAllDay(false);
  };
  const addEndDate = () => {
    setEndDate(shiftDay(date, 1));
    setHasEnd(true);
  };
  const removeEndDate = () => {
    setHasEnd(false);
    setEndDate(date);
    if (!allDay && end < start) setEnd(addMinutes(start, 60));
  };
  const onEndDate = (d: string) => {
    const next = d < date ? date : d;
    setEndDate(next);
    // Back to one day: the end can't be before the start.
    if (next === date && end < start) setEnd(addMinutes(start, 60));
  };

  const field = [styles.field, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }];
  const rowBorder = { borderBottomColor: theme.border };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{
          title: isNew ? 'New event' : 'Event',
          headerLeft: () => (
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
            </Pressable>
          ),
          headerRight: () => (
            <Pressable onPress={save} disabled={!canSave} hitSlop={12} accessibilityLabel={isNew ? 'Add' : 'Save'}>
              <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600', opacity: canSave ? 1 : 0.4 }}>
                {isNew ? 'Add' : 'Save'}
              </Text>
            </Pressable>
          ),
        }}
      />

      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="Title"
        placeholderTextColor={theme.textMuted}
        autoFocus={isNew}
        returnKeyType="done"
        style={[field, styles.titleField]}
        accessibilityLabel="Title"
      />
      <Pressable
        onPress={() => setPickingPlace(true)}
        style={[styles.peopleRow, { backgroundColor: theme.surface, borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel={place ? `Place: ${place.name}. Tap to change` : 'Add a place'}
      >
        <Text style={[styles.rowLabel, { color: theme.text }]}>Where</Text>
        <Text style={[styles.peopleText, { color: place ? theme.text : theme.textMuted }]} numberOfLines={2}>
          {place ? place.name : 'Add a place'}
        </Text>
      </Pressable>
      {place?.placeId && place.placeId === occ?.place_id ? (
        <Pressable
          onPress={() => router.push(`/place/${place.placeId}`)}
          style={styles.placeLink}
          accessibilityRole="link"
          accessibilityLabel={`Every event at ${place.name}`}
        >
          <Text style={{ color: theme.accent, fontSize: 14 }}>
            Every event at {place.name} ›
          </Text>
        </Pressable>
      ) : null}
      <PlacePicker
        key={pickingPlace ? 'open' : 'closed'}
        visible={pickingPlace}
        current={place}
        places={places}
        usage={usage}
        onCancel={() => setPickingPlace(false)}
        onPick={(choice) => {
          setPlace(choice);
          setPickingPlace(false);
        }}
      />

      <Pressable
        onPress={() => setPicking(true)}
        style={[styles.peopleRow, { backgroundColor: theme.surface, borderColor: theme.border }]}
        accessibilityRole="button"
        accessibilityLabel={who.length ? `People: ${who.map((c) => c.name).join(', ')}. Tap to change` : 'Add people'}
      >
        <Text style={[styles.rowLabel, { color: theme.text }]}>People</Text>
        <Text style={[styles.peopleText, { color: who.length ? theme.text : theme.textMuted }]} numberOfLines={2}>
          {who.length ? who.map((c) => c.name).join(', ') : 'Who was there?'}
        </Text>
      </Pressable>
      {savedPeople.length > 0 ? (
        <View style={[styles.placeLink, styles.personLinks]}>
          <Text style={{ color: theme.textMuted, fontSize: 14 }}>Every event with</Text>
          {savedPeople.map((c) => (
            <Pressable
              key={c.personId}
              onPress={() => router.push(`/person/${c.personId}`)}
              hitSlop={6}
              accessibilityRole="link"
              accessibilityLabel={`Every event with ${c.name}`}
            >
              <Text style={{ color: theme.accent, fontSize: 14 }}>{c.name} ›</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {occ?.repeating && who.length > 0 ? (
        <Text style={[styles.hint, { color: theme.textMuted, marginTop: -spacing.sm }]}>
          People show on every time this event repeats.
        </Text>
      ) : null}
      <PeoplePicker
        key={picking ? 'open' : 'closed'}
        visible={picking}
        initial={who}
        people={people}
        onCancel={() => setPicking(false)}
        onDone={(choices) => {
          setWho(choices);
          setPicking(false);
        }}
      />

      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={[styles.row, hasEnd || !allDay ? rowBorder : null]}>
          <Text style={[styles.rowLabel, { color: theme.text }]}>{hasEnd ? 'Starts' : 'Date'}</Text>
          <View style={styles.pickers}>
            <DateTimeField mode="date" value={date} onChange={onStartDate} label="Date" />
            {!allDay && hasEnd && <DateTimeField mode="time" value={start} onChange={onStart} label="Start time" />}
          </View>
        </View>
        {hasEnd ? (
          <View style={styles.row}>
            <Text style={[styles.rowLabel, { color: theme.text }]}>Ends</Text>
            <View style={styles.pickers}>
              <DateTimeField key={`end-${date}`} mode="date" value={endDate} onChange={onEndDate} label="End date" />
              {!allDay && (
                <DateTimeField key={`end-${start}-${endDate}`} mode="time" value={end} onChange={onEnd} label="End time" />
              )}
            </View>
          </View>
        ) : null}
        {!allDay && !hasEnd ? (
          <>
            <View style={[styles.row, rowBorder]}>
              <Text style={[styles.rowLabel, { color: theme.text }]}>Starts</Text>
              <DateTimeField mode="time" value={start} onChange={onStart} label="Start time" />
            </View>
            <View style={styles.row}>
              <Text style={[styles.rowLabel, { color: theme.text }]}>Ends</Text>
              <DateTimeField key={`end-${start}`} mode="time" value={end} onChange={onEnd} label="End time" />
            </View>
          </>
        ) : null}
      </View>
      <View style={styles.adders}>
        <Pressable onPress={allDay ? addTime : () => setAllDay(true)} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: theme.accent, fontSize: 15 }}>{allDay ? '+ Add time' : 'Remove time'}</Text>
        </Pressable>
        <Pressable onPress={hasEnd ? removeEndDate : addEndDate} hitSlop={8} accessibilityRole="button">
          <Text style={{ color: theme.accent, fontSize: 15 }}>{hasEnd ? 'Remove end date' : '+ Add end date'}</Text>
        </Pressable>
      </View>
      {multiDay ? (
        <Text style={[styles.hint, { color: theme.textMuted, marginTop: -spacing.sm }]}>
          {span + 1} days. Shows on every day from start to end, so you can see you’re busy.
        </Text>
      ) : null}
      {during.length > 0 ? (
        <Text style={[styles.hint, { color: theme.textMuted, marginTop: -spacing.sm }]} testID="during-trip">
          {during.map((o) => `During ${o.title}, ${formatDayRange(o.date, o.end_date)}`).join('\n')}
        </Text>
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.label, { color: theme.textMuted }]}>
          Repeat{repeat ? ` · ${describeRecurrence(repeat, date)}` : ''}
        </Text>
        <RepeatPicker
          value={repeat}
          onChange={(r: Recurrence | null) => setRepeat(r as EventRecurrence | null)}
          fixedDaysOnly
        />
        {tooLong && repeat && (
          <Text style={[styles.hint, { color: theme.danger }]}>
            A {span + 1}-day event can’t repeat {describeRecurrence(repeat, null).toLowerCase()}: it would run into
            the next one. Shorten it or pick a longer repeat.
          </Text>
        )}
        {occ?.repeating && (
          <Text style={[styles.hint, { color: theme.textMuted }]}>
            {occ.date !== occ.originalDate
              ? 'This one was moved. Saving asks whether to change just this one or all future ones.'
              : 'Saving asks whether to change just this one or all future ones.'}
          </Text>
        )}
      </View>

      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="Notes"
        placeholderTextColor={theme.textMuted}
        multiline
        style={[field, styles.notesField]}
        accessibilityLabel="Notes"
      />

      {!isNew && (
        <Pressable onPress={remove} style={styles.deleteBtn}>
          <Text style={{ color: theme.danger, fontSize: 16 }}>Delete event</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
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
  card: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 52,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'transparent',
  },
  rowLabel: { fontSize: 16 },
  pickers: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  adders: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  peopleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  peopleText: { flex: 1, fontSize: 16, textAlign: 'right' },
  placeLink: { marginTop: -spacing.sm, paddingHorizontal: spacing.xs },
  personLinks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xs },
  section: { gap: spacing.sm },
  label: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  hint: { fontSize: 13, lineHeight: 18 },
  deleteBtn: { alignItems: 'center', padding: spacing.md },
});
