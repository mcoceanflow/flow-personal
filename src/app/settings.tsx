import { Pressable, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { radius, spacing, useTheme } from '@/theme';

export default function Settings() {
  const theme = useTheme();
  const { session } = useAuth();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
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

      <Text style={[styles.version, { color: theme.textMuted }]}>
        Flow {Constants.expoConfig?.version ?? ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.lg, gap: spacing.md },
  card: { borderRadius: radius.md, padding: spacing.lg, gap: spacing.xs },
  label: { fontSize: 13 },
  version: { textAlign: 'center', marginTop: spacing.lg, fontSize: 13 },
});
