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
});
