import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { radius, spacing, useTheme } from '@/theme';

export default function SignIn() {
  const theme = useTheme();
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const submit = async () => {
    setBusy(true);
    setMessage(null);
    const credentials = { email: email.trim(), password };
    const { data, error } =
      mode === 'signIn'
        ? await supabase.auth.signInWithPassword(credentials)
        : await supabase.auth.signUp(credentials);
    setBusy(false);
    if (error) {
      setMessage({ text: error.message, error: true });
    } else if (mode === 'signUp' && !data.session) {
      setMessage({ text: 'Check your email to confirm your account, then sign in.', error: false });
      setMode('signIn');
    }
    // On success the auth listener switches to the main screen automatically.
  };

  const inputStyle = [
    styles.input,
    { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border },
  ];

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={[styles.flex, styles.container]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Text style={[styles.brand, { color: theme.text }]}>Flow</Text>
        <Text style={[styles.tagline, { color: theme.textMuted }]}>
          One calm place for everything going on in your life.
        </Text>

        {!isSupabaseConfigured ? (
          <Text style={{ color: theme.danger, textAlign: 'center' }}>
            Supabase is not configured yet. Add EXPO_PUBLIC_SUPABASE_URL and
            EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY (see README).
          </Text>
        ) : (
          <View style={styles.form}>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              textContentType="emailAddress"
              style={inputStyle}
            />
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="Password"
              placeholderTextColor={theme.textMuted}
              secureTextEntry
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              textContentType={mode === 'signIn' ? 'password' : 'newPassword'}
              onSubmitEditing={submit}
              style={inputStyle}
            />
            <Pressable
              onPress={submit}
              disabled={busy || !email || !password}
              style={[
                styles.button,
                { backgroundColor: theme.accent, opacity: busy || !email || !password ? 0.5 : 1 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={theme.accentText} />
              ) : (
                <Text style={[styles.buttonText, { color: theme.accentText }]}>
                  {mode === 'signIn' ? 'Sign in' : 'Create account'}
                </Text>
              )}
            </Pressable>

            {message && (
              <Text style={{ color: message.error ? theme.danger : theme.textMuted, textAlign: 'center' }}>
                {message.text}
              </Text>
            )}

            <Pressable onPress={() => setMode(mode === 'signIn' ? 'signUp' : 'signIn')}>
              <Text style={{ color: theme.accent, textAlign: 'center', marginTop: spacing.sm }}>
                {mode === 'signIn' ? 'New here? Create an account' : 'Have an account? Sign in'}
              </Text>
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { justifyContent: 'center', padding: spacing.xl, gap: spacing.lg },
  brand: { fontSize: 44, fontWeight: '700', textAlign: 'center' },
  tagline: { fontSize: 16, textAlign: 'center', marginBottom: spacing.lg },
  form: { gap: spacing.md },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 16,
  },
  button: {
    borderRadius: radius.md,
    paddingVertical: spacing.md + 2,
    alignItems: 'center',
  },
  buttonText: { fontSize: 16, fontWeight: '600' },
});
