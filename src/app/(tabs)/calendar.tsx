import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useEvents } from '@/providers/EventsProvider';
import { useSettings } from '@/providers/SettingsProvider';
import { useSelectedDay } from '@/providers/SelectedDayProvider';
import { MonthGrid } from '@/components/MonthGrid';
import { MonthSwipe } from '@/components/MonthSwipe';
import { peopleByEvent, withNames } from '@/lib/people';
import { GoToDate } from '@/components/GoToDate';
import { SwipeToDelete } from '@/components/SwipeToDelete';
import { askScope } from '@/components/askScope';
import {
  addMonths,
  agendaDays,
  agendaRange,
  byDay,
  dayAtOffset,
  dayOfSpan,
  monthEnd,
  monthStart,
  occurrencesBetween,
  oneOffOnly,
  spanBands,
  timeOnDay,
  type Occurrence,
} from '@/lib/events';
import { formatDay, formatLongDay, fromDayString, today as getToday } from '@/lib/dates';
import { radius, spacing, useTheme } from '@/theme';

function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
}

/** "Today · Thursday, December 3" or "Saturday, December 12". */
function dayHeader(day: string): string {
  const rel = formatDay(day);
  const long = formatLongDay(day);
  return rel === 'Today' || rel === 'Tomorrow' || rel === 'Yesterday' ? `${rel} · ${long}` : long;
}

function monthTitle(month: string): string {
  const d = fromDayString(month);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

export default function CalendarScreen() {
  const theme = useTheme();
  const { events, exceptions, people, eventPeople, loading, error, refresh, deleteEvent, cancelOccurrence, deleteFuture } =
    useEvents();
  const whoByEvent = useMemo(() => peopleByEvent(eventPeople, people), [eventPeople, people]);
  // The day rollover decides which day is "today"; re-render when it changes.
  useSettings();
  const today = getToday();

  const [selected, setSelected] = useState(today);
  const [viewMonth, setViewMonth] = useState(monthStart(today));
  // An empty day that was tapped stays listed (so the list has somewhere to scroll to)
  // until another day is tapped, so the list doesn't jump while scrolling away from it.
  const [pinned, setPinned] = useState<string | null>(null);
  // Flow mode (tap the month): only one-off plans, without the repeating routine.
  const [flow, setFlow] = useState(false);
  // The day you pick here is the one the Tasks tab shows when you switch over.
  const { pickDay } = useSelectedDay();
  // Hold the month name to jump to any date (handy for going back years).
  const [jumping, setJumping] = useState(false);
  const shown = useMemo(() => (flow ? oneOffOnly(events) : events), [flow, events]);
  const [refreshing, setRefreshing] = useState(false);
  const [listHeight, setListHeight] = useState(400);

  // The list covers last month to six months ahead, stretched to any month you page to.
  // In Flow mode it reaches every one-off event, however far ahead (or back) it is.
  const { from, to } = useMemo(() => agendaRange(today, viewMonth, flow ? shown : undefined), [today, viewMonth, flow, shown]);

  const occurrences = useMemo(
    () => occurrencesBetween(shown, exceptions, from, to),
    [shown, exceptions, from, to],
  );
  // An event lasting several days (a trip) is listed, and shows busy, on each of its days.
  const days = useMemo(() => byDay(occurrences, from, to), [occurrences, from, to]);
  const busy = useMemo(() => new Set(days.keys()), [days]);
  const bands = useMemo(() => spanBands(occurrences), [occurrences]);
  const listed = useMemo(
    () => agendaDays(days, pinned ? [today, pinned] : [today], from, to),
    [days, pinned, today, from, to],
  );

  // Where each day's header sits in the list, for scrolling to a day and for following the scroll.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const offsets = useRef(new Map<string, number>());
  const pending = useRef<{ day: string; animated: boolean } | null>({ day: today, animated: false });
  const ignoreScrollUntil = useRef(0);

  const scrollTo = useCallback((day: string, animated: boolean) => {
    const y = offsets.current.get(day);
    if (y === undefined) {
      pending.current = { day, animated };
      return;
    }
    pending.current = null;
    ignoreScrollUntil.current = Date.now() + (animated ? 700 : 150);
    scrollRef.current?.scrollTo({ y, animated });
  }, []);

  const onSectionLayout = useCallback(
    (day: string, e: LayoutChangeEvent) => {
      offsets.current.set(day, e.nativeEvent.layout.y);
      if (pending.current?.day === day) {
        const { animated } = pending.current;
        // Wait a frame so the sections around it have their final positions too.
        requestAnimationFrame(() => scrollTo(day, animated));
      }
    },
    [scrollTo],
  );

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (Date.now() < ignoreScrollUntil.current) return;
      const y = e.nativeEvent.contentOffset.y;
      const list = listed
        .map((day) => ({ day, y: offsets.current.get(day) ?? Infinity }))
        .filter((o) => o.y !== Infinity);
      const day = dayAtOffset(list, y + 12);
      if (!day || day === selected) return;
      setSelected(day);
      pickDay(day);
      if (monthStart(day) !== viewMonth) setViewMonth(monthStart(day));
    },
    [listed, selected, viewMonth, pickDay],
  );

  const select = useCallback(
    (day: string) => {
      tap();
      // Jumping back adds earlier months to the top of the list, which shifts it; don't let
      // that shift be read as you scrolling to another day.
      ignoreScrollUntil.current = Date.now() + 700;
      setSelected(day);
      pickDay(day);
      setPinned(day);
      setViewMonth(monthStart(day));
      // Listing a newly pinned day (and dropping the last one) moves sections around, so scroll
      // once the list has laid out again: a new section scrolls from its onLayout, and a day
      // that was already listed scrolls here.
      pending.current = { day, animated: true };
      setTimeout(() => {
        if (pending.current?.day === day && offsets.current.has(day)) scrollTo(day, true);
      }, 80);
    },
    [scrollTo, pickDay],
  );

  // Paging months jumps to that month's first event (or today, or the 1st if it's empty).
  const stepMonth = (n: number) => {
    const month = addMonths(viewMonth, n);
    const end = monthEnd(month);
    // (A trip that began last month counts from the 1st.)
    const starts = occurrencesBetween(shown, exceptions, month, end)[0]?.date;
    const first = starts && starts < month ? month : starts;
    const target = today >= month && today <= end ? today : (first ?? month);
    select(target);
  };

  const goToday = () => select(today);

  const toggleFlow = () => {
    tap();
    // The list changes under you, so start again from the selected day (and don't let the
    // jump while it re-lays out move the selection).
    ignoreScrollUntil.current = Date.now() + 500;
    setFlow((f) => !f);
    pending.current = { day: selected, animated: false };
    setTimeout(() => {
      if (pending.current?.day === selected && offsets.current.has(selected)) scrollTo(selected, false);
    }, 80);
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  }, [refresh]);

  const openNew = () => router.push({ pathname: '/event/[id]', params: { id: 'new', date: selected } });
  const open = (o: Occurrence) =>
    router.push({ pathname: '/event/[id]', params: { id: o.event.id, date: o.originalDate } });

  // Swipe to delete: a repeating event asks "this one or all future?" first.
  const confirmDelete = (o: Occurrence) =>
    o.repeating
      ? async () => {
          const scope = await askScope('delete', o.title);
          if (!scope) return 'keep' as const;
          if (scope === 'one') cancelOccurrence(o);
          else deleteFuture(o);
          return 'delete' as const;
        }
      : undefined;

  const showToday = selected !== today || viewMonth !== monthStart(today);
  const lastMonth = fromDayString(to).toLocaleDateString(undefined, { month: 'long' });

  return (
    <SafeAreaView edges={['top']} style={[styles.flex, { backgroundColor: theme.background }]}>
      <View style={styles.top}>
        <View style={styles.titleRow}>
          <Pressable
            onPress={toggleFlow}
            onLongPress={() => {
              if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setJumping(true);
            }}
            delayLongPress={400}
            style={styles.flex}
            accessibilityRole="button"
            accessibilityLabel={
              flow
                ? `${monthTitle(viewMonth)}, one-off events only. Tap to show everything, hold to go to a date`
                : `${monthTitle(viewMonth)}. Tap to hide repeating events, hold to go to a date`
            }
          >
            <Text
              style={[styles.title, { color: flow ? theme.accent : theme.text }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              testID="month-title"
            >
              {monthTitle(viewMonth)}
            </Text>
          </Pressable>
          {showToday && (
            <Pressable onPress={goToday} hitSlop={10} accessibilityLabel="Back to today" style={styles.todayBtn}>
              <Text style={{ color: theme.accent, fontSize: 16 }}>Today</Text>
            </Pressable>
          )}
          <Pressable onPress={() => stepMonth(-1)} hitSlop={10} style={styles.arrow} accessibilityLabel="Previous month">
            <Text style={[styles.arrowText, { color: theme.accent }]}>‹</Text>
          </Pressable>
          <Pressable onPress={() => stepMonth(1)} hitSlop={10} style={styles.arrow} accessibilityLabel="Next month">
            <Text style={[styles.arrowText, { color: theme.accent }]}>›</Text>
          </Pressable>
          <Pressable
            onPress={openNew}
            hitSlop={8}
            style={[styles.addBtn, { backgroundColor: theme.accent }]}
            accessibilityLabel="Add event"
          >
            <Text style={{ color: theme.accentText, fontSize: 22, lineHeight: 24, fontWeight: '600' }}>+</Text>
          </Pressable>
        </View>
        <View style={styles.gridClip}>
          <MonthSwipe onStep={stepMonth}>
            <MonthGrid month={viewMonth} selected={selected} today={today} busy={busy} bands={bands} onSelect={select} />
          </MonthSwipe>
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      {error && (
        <Text style={[styles.error, { color: theme.danger }]} onPress={refresh}>
          {error} — tap to retry
        </Text>
      )}

      {loading ? (
        <View style={[styles.flex, styles.center]}>
          <ActivityIndicator color={theme.accent} />
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={styles.list}
          onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}
          onScroll={onScroll}
          scrollEventThrottle={32}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {listed.map((day) => {
            const list = days.get(day) ?? [];
            const isSelected = day === selected;
            return (
              <View key={day} onLayout={(e) => onSectionLayout(day, e)} style={styles.section}>
                <Pressable onPress={() => select(day)} accessibilityRole="header">
                  <Text
                    style={[
                      styles.dayHeader,
                      { color: isSelected ? theme.accent : theme.textMuted },
                    ]}
                  >
                    {dayHeader(day)}
                  </Text>
                </Pressable>
                {list.length === 0 ? (
                  <Pressable onPress={openNew}>
                    <Text style={[styles.empty, { color: theme.textMuted }]}>
                      Nothing planned. Tap + to add an event.
                    </Text>
                  </Pressable>
                ) : (
                  <View style={{ gap: spacing.sm }}>
                    {list.map((o) => (
                      <SwipeToDelete
                        key={o.key}
                        label={o.title}
                        onDelete={o.repeating ? () => {} : () => deleteEvent(o.event.id)}
                        confirm={confirmDelete(o)}
                      >
                        <EventRow
                          occ={o}
                          day={day}
                          names={(whoByEvent.get(o.event.id) ?? []).map((p) => p.name)}
                          onPress={() => open(o)}
                        />
                      </SwipeToDelete>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
          {/* Room to scroll the last day up to the top, so the calendar can follow it. */}
          <View style={{ minHeight: Math.max(0, listHeight - 120), paddingTop: spacing.xl }}>
            <Text style={[styles.end, { color: theme.textMuted }]}>
              {flow ? 'That’s every one-off event.' : `Showing events through ${lastMonth}.`}
            </Text>
          </View>
        </ScrollView>
      )}
      <GoToDate
        key={jumping ? `open-${selected}` : 'closed'}
        visible={jumping}
        initial={selected}
        onClose={() => setJumping(false)}
        onGo={(day) => {
          setJumping(false);
          select(day);
        }}
      />
    </SafeAreaView>
  );
}

function EventRow({
  occ,
  day,
  names,
  onPress,
}: {
  occ: Occurrence;
  day: string;
  names: string[];
  onPress: () => void;
}) {
  const theme = useTheme();
  const time = timeOnDay(occ, day);
  const moved = occ.date !== occ.originalDate;
  const span = dayOfSpan(occ, day);
  const notes: string[] = [];
  if (span) notes.push(`Day ${span.day} of ${span.of}`);
  if (occ.location) notes.push(occ.location);
  if (moved) notes.push(`Moved from ${formatDay(occ.originalDate)}`);
  else if (occ.changed) notes.push('Changed this time');
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.surface, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${occ.title}, ${time}${span ? `, day ${span.day} of ${span.of}` : ''}${occ.location ? `, ${occ.location}` : ''}${names.length ? `, ${withNames(names)}` : ''}`}
    >
      <View style={[styles.bar, { backgroundColor: theme.accent }]} />
      <Text style={[styles.time, { color: theme.textMuted }]}>{time.replace(' – ', '\n')}</Text>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, { color: theme.text }]} numberOfLines={2}>
          {occ.title}
          {occ.repeating ? <Text style={{ color: theme.textMuted }}>{'  ↻'}</Text> : null}
        </Text>
        {notes.length > 0 && (
          <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
            {notes.join(' · ')}
          </Text>
        )}
        {names.length > 0 && (
          <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
            {withNames(names)}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xs },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: 0.3 },
  todayBtn: { paddingHorizontal: spacing.xs },
  arrow: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 34, lineHeight: 38, fontWeight: '300' },
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.xs,
  },
  // The month slides within its own area, not over the list or the title.
  gridClip: { overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth },
  list: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  section: { paddingBottom: spacing.md },
  dayHeader: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  empty: { fontSize: 15, paddingVertical: spacing.xs },
  end: { fontSize: 13, textAlign: 'center' },
  error: { padding: spacing.md, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: spacing.md,
    paddingRight: spacing.md,
    overflow: 'hidden',
  },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2, marginLeft: spacing.sm },
  time: { width: 64, fontSize: 13, fontVariant: ['tabular-nums'] },
  rowTitle: { fontSize: 16, fontWeight: '500' },
  meta: { fontSize: 13, marginTop: 2 },
});
