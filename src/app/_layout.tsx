import type { PropsWithChildren } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '@/providers/AuthProvider';
import { TasksProvider } from '@/providers/TasksProvider';
import { EventsProvider } from '@/providers/EventsProvider';
import { RecsProvider } from '@/providers/RecsProvider';
import { SettingsProvider } from '@/providers/SettingsProvider';
import { SelectedDayProvider } from '@/providers/SelectedDayProvider';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useTheme } from '@/theme';

function RootStack() {
  const { session, loading } = useAuth();
  const theme = useTheme();

  if (loading) {
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.background }}
      >
        <ActivityIndicator color={theme.accent} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.background },
        headerTintColor: theme.accent,
        headerTitleStyle: { color: theme.text },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: theme.background },
      }}
    >
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(tabs)" options={{ title: 'Flow', headerShown: false }} />
        <Stack.Screen name="task/[id]" options={{ title: 'Task', presentation: 'modal' }} />
        <Stack.Screen name="event/[id]" options={{ title: 'Event', presentation: 'modal' }} />
        <Stack.Screen name="place/[id]" options={{ title: 'Place', presentation: 'modal' }} />
        <Stack.Screen name="person/[id]" options={{ title: 'Person', presentation: 'modal' }} />
        <Stack.Screen name="rec/[id]" options={{ title: 'Recommendation', presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

function SessionScopedProviders({ children }: PropsWithChildren) {
  const { session } = useAuth();
  // Remount per user so no data leaks between accounts after sign-out.
  const key = session?.user.id ?? 'signed-out';
  return (
    <TasksProvider key={key}>
      <EventsProvider key={key}>
        <RecsProvider key={key}>
          <SelectedDayProvider>{children}</SelectedDayProvider>
        </RecsProvider>
      </EventsProvider>
    </TasksProvider>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SettingsProvider>
        <AuthProvider>
          <SessionScopedProviders>
            <StatusBar style="auto" />
            <RootStack />
          </SessionScopedProviders>
        </AuthProvider>
      </SettingsProvider>
    </GestureHandlerRootView>
  );
}
