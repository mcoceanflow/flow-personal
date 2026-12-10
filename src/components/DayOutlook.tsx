import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useEvents } from "@/providers/EventsProvider";
import {
  dayOfSpan,
  eventsOnDay,
  timeOnDay,
  type Occurrence,
} from "@/lib/events";
import { radius, spacing, useTheme } from "@/theme";

/**
 * The day outlook on the Tasks tab (hold the date to show it, tap the date to hide it):
 * the shown day's events in a small card above the to-dos. Tap one to open it.
 */
export function DayOutlook({ day }: { day: string }) {
  const theme = useTheme();
  const { events, exceptions } = useEvents();
  const list = useMemo(
    () => eventsOnDay(events, exceptions, day),
    [events, exceptions, day],
  );

  const open = (o: Occurrence) =>
    router.push({
      pathname: "/event/[id]",
      params: { id: o.event.id, date: o.originalDate },
    });

  return (
    <View testID="day-outlook">
      <Text style={[styles.heading, { color: theme.textMuted }]}>
        Events{list.length > 0 ? `  ${list.length}` : ""}
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        {list.length === 0 ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>
            No events this day
          </Text>
        ) : (
          list.map((o) => {
            const span = dayOfSpan(o, day);
            const notes = [
              span ? `Day ${span.day} of ${span.of}` : null,
              o.location,
            ]
              .filter(Boolean)
              .join(" · ");
            const time = timeOnDay(o, day);
            return (
              <Pressable
                key={`${o.event.id}-${o.originalDate}`}
                onPress={() => open(o)}
                style={({ pressed }) => [
                  styles.row,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${o.title}, ${time}${notes ? `, ${notes}` : ""}`}
              >
                <View style={[styles.bar, { backgroundColor: theme.accent }]} />
                <Text
                  style={[styles.time, { color: theme.textMuted }]}
                  numberOfLines={1}
                >
                  {time}
                </Text>
                <View style={styles.flex}>
                  <Text
                    style={[styles.title, { color: theme.text }]}
                    numberOfLines={1}
                  >
                    {o.title}
                  </Text>
                  {notes ? (
                    <Text
                      style={[styles.meta, { color: theme.textMuted }]}
                      numberOfLines={1}
                    >
                      {notes}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  // Same look as the Someday / Done headings.
  heading: {
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  bar: { width: 3, alignSelf: "stretch", borderRadius: 2 },
  time: { width: 100, fontSize: 13 },
  title: { fontSize: 15, fontWeight: "500" },
  meta: { fontSize: 12, marginTop: 1 },
  empty: { fontSize: 14, paddingVertical: spacing.sm },
});
