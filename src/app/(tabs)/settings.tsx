import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { ROLLOVER_HOURS, useSettings } from '@/providers/SettingsProvider';
import { APP_VERSION } from '@/lib/version';
import { radius, spacing, useTheme } from '@/theme';

function hourLabel(h: number): string {
  return h === 0 ? 'Midnight' : `${h} AM`;
}

/** Settings tab: start of day, account, and the version (so the owner can confirm an update arrived). */
export default function Settings() {
  const theme = useTheme();
  const { session } = useAuth();
  const { settings, update } = useSettings();
  const rollover = settings.dayRolloverHour;

  const pick = (h: number) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync();
    update({ dayRolloverHour: h });
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
          Settings
        </Text>
        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>Your day</Text>
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>New day starts at</Text>
          <Text style={[styles.help, { color: theme.textMuted }]}>
            {rollover === 0
              ? 'Each day ends at midnight.'
              : `Until ${hourLabel(rollover)}, Flow keeps showing the previous day, and anything you tick off counts for it.`}
          </Text>
          <View style={styles.chips}>
            {ROLLOVER_HOURS.map((h) => {
              const selected = h === rollover;
              return (
                <Pressable
                  key={h}
                  onPress={() => pick(h)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? theme.accent : 'transparent',
                      borderColor: selected ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text style={{ color: selected ? theme.accentText : theme.text, fontSize: 15 }}>
                    {hourLabel(h)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={[styles.sectionTitle, { color: theme.textMuted }]}>Account</Text>
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <Text style={[styles.label, { color: theme.textMuted }]}>Signed in as</Text>
          <Text style={{ color: theme.text, fontSize: 16 }}>{session?.user.email}</Text>
        </View>

        <Pressable
          onPress={() => supabase.auth.signOut()}
          style={[styles.card, { backgroundColor: theme.surface, alignItems: 'center' }]}
        >
          <Text style={{ color: theme.danger, fontSize: 16 }}>Sign out</Text>
        </Pressable>

        <View style={styles.versionBlock}>
          <Text style={[styles.version, { color: theme.text }]}>Flow {APP_VERSION}</Text>
          <Text style={[styles.build, { color: theme.textMuted }]}>
            Installed build {Constants.expoConfig?.version ?? '?'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.md },
  title: { fontSize: 30, fontWeight: '700', letterSpacing: 0.3 },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.sm,
  },
  card: { borderRadius: radius.md, padding: spacing.lg, gap: spacing.xs },
  help: { fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  label: { fontSize: 13 },
  versionBlock: { alignItems: 'center', marginTop: spacing.lg, gap: 2 },
  version: { fontSize: 15, fontWeight: '600' },
  build: { fontSize: 12 },
});
