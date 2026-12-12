import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { useTheme } from '@/theme';

/** A small tick-in-a-box, drawn with views so no icon font is needed. */
function TasksIcon({ color }: { color: string }) {
  return (
    <View style={[icon.box, { borderColor: color }]}>
      <View style={[icon.tick, { borderColor: color }]} />
    </View>
  );
}

/** A small calendar page: a top bar and two rows of dots. */
function CalendarIcon({ color }: { color: string }) {
  return (
    <View style={[icon.box, { borderColor: color, justifyContent: 'flex-start' }]}>
      <View style={[icon.bar, { backgroundColor: color }]} />
      {[0, 1].map((row) => (
        <View key={row} style={icon.dots}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[icon.dot, { backgroundColor: color }]} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** A small person: a round head over rounded shoulders. */
function PeopleIcon({ color }: { color: string }) {
  return (
    <View style={icon.person}>
      <View style={[icon.head, { borderColor: color }]} />
      <View style={[icon.shoulders, { borderColor: color }]} />
    </View>
  );
}

/** A speech bubble with a little tail: something someone told you about. */
function RecsIcon({ color }: { color: string }) {
  const theme = useTheme();
  return (
    <View style={icon.bubbleWrap}>
      <View style={[icon.bubble, { borderColor: color }]}>
        {[0, 1].map((i) => (
          <View key={i} style={[icon.bubbleLine, { backgroundColor: color, width: i ? 7 : 11 }]} />
        ))}
      </View>
      <View style={[icon.tail, { borderColor: color, backgroundColor: theme.background }]} />
    </View>
  );
}

/** Three slider lines with knobs: the usual "settings" sign, drawn with views. */
function SettingsIcon({ color }: { color: string }) {
  const theme = useTheme();
  return (
    <View style={icon.sliders}>
      {[6, 14, 9].map((knob, i) => (
        <View key={i} style={icon.sliderRow}>
          <View style={[icon.sliderLine, { backgroundColor: color }]} />
          <View style={[icon.knob, { left: knob, borderColor: color, backgroundColor: theme.background }]} />
        </View>
      ))}
    </View>
  );
}

export default function TabsLayout() {
  const theme = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.accent,
        tabBarInactiveTintColor: theme.textMuted,
        tabBarStyle: { backgroundColor: theme.background, borderTopColor: theme.border },
        sceneStyle: { backgroundColor: theme.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Tasks', tabBarIcon: ({ color }) => <TasksIcon color={color as string} /> }}
      />
      <Tabs.Screen
        name="calendar"
        options={{ title: 'Calendar', tabBarIcon: ({ color }) => <CalendarIcon color={color as string} /> }}
      />
      <Tabs.Screen
        name="people"
        options={{ title: 'People', tabBarIcon: ({ color }) => <PeopleIcon color={color as string} /> }}
      />
      <Tabs.Screen
        name="recs"
        options={{ title: 'Recs', tabBarIcon: ({ color }) => <RecsIcon color={color as string} /> }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: 'Settings', tabBarIcon: ({ color }) => <SettingsIcon color={color as string} /> }}
      />
    </Tabs>
  );
}

const icon = StyleSheet.create({
  box: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tick: {
    width: 6,
    height: 11,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }],
    marginTop: -3,
  },
  bar: { alignSelf: 'stretch', height: 4 },
  dots: { flexDirection: 'row', gap: 3, marginTop: 2.5 },
  dot: { width: 3, height: 3, borderRadius: 1.5 },
  person: { width: 22, height: 22, alignItems: 'center', justifyContent: 'flex-end' },
  head: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 2, marginBottom: 1.5 },
  shoulders: {
    width: 18,
    height: 9,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
  },
  bubbleWrap: { width: 22, height: 22 },
  bubble: {
    width: 22,
    height: 17,
    borderWidth: 2,
    borderRadius: 6,
    justifyContent: 'center',
    paddingLeft: 3,
    gap: 2.5,
    zIndex: 1,
  },
  bubbleLine: { height: 2, borderRadius: 1 },
  // A small square turned 45°, its top half hidden behind the bubble.
  tail: {
    position: 'absolute',
    left: 4,
    top: 12,
    width: 7,
    height: 7,
    borderRightWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }],
  },
  sliders: { width: 22, height: 22, justifyContent: 'space-around', paddingVertical: 1 },
  sliderRow: { height: 6, justifyContent: 'center' },
  sliderLine: { height: 2, borderRadius: 1 },
  knob: { position: 'absolute', top: 0, width: 6, height: 6, borderRadius: 3, borderWidth: 2 },
});
