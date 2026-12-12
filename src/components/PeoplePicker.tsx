import { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { choiceKey, matchPeople, needsContact, type Person, type PersonChoice } from '@/lib/people';
import {
  addToPhoneContacts,
  askForContacts,
  contactsAccess,
  contactsSupported,
  searchContacts,
  type ContactsAccess,
  type PhoneContact,
} from '@/lib/contacts';
import { radius, spacing, useTheme } from '@/theme';

type Props = {
  visible: boolean;
  /** Who's already chosen. */
  initial: PersonChoice[];
  /** Flow's people. */
  people: Person[];
  onDone: (choices: PersonChoice[]) => void;
  onCancel: () => void;
  /** The sheet's heading (default "Who was there?"). */
  title?: string;
};

/**
 * "Who was there?": pick any number of people from the ones you've added to Flow before, from
 * your iPhone contacts, or by typing a name. Remounted each time it opens.
 */
export function PeoplePicker({ visible, initial, people, onDone, onCancel, title = 'Who was there?' }: Props) {
  const theme = useTheme();
  const [chosen, setChosen] = useState<PersonChoice[]>(initial);
  const [query, setQuery] = useState('');
  const [access, setAccess] = useState<ContactsAccess | null>(null);
  const [contacts, setContacts] = useState<PhoneContact[]>([]);
  /** Choices just saved to the phone's contacts that Flow couldn't link (no contacts access). */
  const [savedToPhone, setSavedToPhone] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!visible) return;
    let live = true;
    contactsAccess().then((a) => live && setAccess(a));
    return () => {
      live = false;
    };
  }, [visible]);

  // Search the phone's contacts as you type (after a short pause).
  useEffect(() => {
    if (!visible || (access !== 'all' && access !== 'limited')) return;
    let live = true;
    const t = setTimeout(() => {
      searchContacts(query)
        .then((rows) => live && setContacts(rows))
        .catch(() => live && setContacts([]));
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [visible, access, query]);

  const chosenKeys = useMemo(() => new Set(chosen.map(choiceKey)), [chosen]);
  const flowMatches = useMemo(() => matchPeople(people, query), [people, query]);
  const linkedContacts = useMemo(() => new Set(people.map((p) => p.contact_id).filter(Boolean)), [people]);
  // Contacts already in Flow show up under "In Flow" instead.
  const contactMatches = contacts.filter((c) => !linkedContacts.has(c.id));
  const typed = query.trim();
  const exact =
    typed &&
    [...flowMatches.map((p) => p.name), ...contactMatches.map((c) => c.name), ...chosen.map((c) => c.name)].some(
      (n) => n.toLowerCase() === typed.toLowerCase(),
    );

  const toggle = (c: PersonChoice) => {
    const key = choiceKey(c);
    setChosen((list) => (list.some((x) => choiceKey(x) === key) ? list.filter((x) => choiceKey(x) !== key) : [...list, c]));
  };
  const addTyped = () => {
    if (!typed) return;
    toggle({ name: typed });
    setQuery('');
  };

  // Chosen people who aren't in your phone's contacts: offer to add them there.
  const notInContacts = contactsSupported ? chosen.filter((c) => needsContact(c, people)) : [];
  const addContact = async (c: PersonChoice) => {
    const key = choiceKey(c);
    try {
      const r = await addToPhoneContacts(c.name);
      if (r.status === 'cancelled') return;
      if (r.contactId) {
        const contactId = r.contactId;
        setChosen((list) => list.map((x) => (choiceKey(x) === key ? { ...x, contactId } : x)));
      } else {
        setSavedToPhone((s) => new Set(s).add(key));
      }
      contactsAccess().then(setAccess);
    } catch {
      Alert.alert('Couldn’t open Contacts', 'Try again, or add them in the Contacts app.');
    }
  };

  const row = (key: string, name: string, selected: boolean, onPress: () => void, sub?: string) => (
    <Pressable
      key={key}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: theme.border, opacity: pressed ? 0.6 : 1 }]}
      accessibilityRole="checkbox"
      aria-checked={selected}
      accessibilityLabel={name}
    >
      <View style={styles.flex}>
        <Text style={[styles.name, { color: theme.text }]}>{name}</Text>
        {sub ? <Text style={[styles.sub, { color: theme.textMuted }]}>{sub}</Text> : null}
      </View>
      <View
        style={[
          styles.check,
          { borderColor: selected ? theme.accent : theme.border, backgroundColor: selected ? theme.accent : 'transparent' },
        ]}
      >
        {selected ? <Text style={{ color: theme.accentText, fontSize: 13, fontWeight: '700' }}>✓</Text> : null}
      </View>
    </Pressable>
  );

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onCancel}>
      <SafeAreaView edges={['bottom']} style={[styles.flex, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.border }]}>
          <Pressable onPress={onCancel} hitSlop={12}>
            <Text style={{ color: theme.accent, fontSize: 16 }}>Cancel</Text>
          </Pressable>
          <Text style={[styles.heading, { color: theme.text }]}>{title}</Text>
          <Pressable onPress={() => onDone(chosen)} hitSlop={12} accessibilityLabel="Done">
            <Text style={{ color: theme.accent, fontSize: 16, fontWeight: '600' }}>Done</Text>
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={addTyped}
            placeholder="Search or type a name"
            placeholderTextColor={theme.textMuted}
            autoFocus
            autoCorrect={false}
            returnKeyType="done"
            style={[styles.search, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
            accessibilityLabel="Search people"
          />
          {chosen.length > 0 && (
            <View style={styles.chips}>
              {chosen.map((c) => (
                <Pressable
                  key={choiceKey(c)}
                  onPress={() => toggle(c)}
                  style={[styles.chip, { backgroundColor: theme.accent }]}
                  accessibilityLabel={`Remove ${c.name}`}
                >
                  <Text style={{ color: theme.accentText, fontSize: 14 }}>{c.name}  ×</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          {notInContacts.length > 0 && (
            <>
              <Text style={[styles.section, { color: theme.textMuted }]}>Not in your contacts</Text>
              {notInContacts.map((c) => {
                const done = savedToPhone.has(choiceKey(c));
                return (
                  <View key={`nc:${choiceKey(c)}`} style={[styles.row, { borderBottomColor: theme.border }]}>
                    <Text style={[styles.name, styles.flex, { color: theme.text }]} numberOfLines={1}>
                      {c.name}
                    </Text>
                    {done ? (
                      <Text style={[styles.sub, { color: theme.textMuted }]}>Added to Contacts ✓</Text>
                    ) : (
                      <Pressable
                        onPress={() => addContact(c)}
                        hitSlop={8}
                        style={({ pressed }) => [styles.addBtn, { borderColor: theme.accent, opacity: pressed ? 0.6 : 1 }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Add ${c.name} to iPhone contacts`}
                      >
                        <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '600' }}>Add to Contacts</Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </>
          )}

          {typed && !exact
            ? row('typed', `Add “${typed}”`, false, addTyped, 'Someone who isn’t in your contacts')
            : null}

          {flowMatches.length > 0 && (
            <>
              <Text style={[styles.section, { color: theme.textMuted }]}>In Flow</Text>
              {flowMatches.map((p) => {
                const c = { personId: p.id, name: p.name };
                return row(choiceKey(c), p.name, chosenKeys.has(choiceKey(c)), () => toggle(c));
              })}
            </>
          )}

          {contactsSupported && (
            <>
              <Text style={[styles.section, { color: theme.textMuted }]}>Contacts</Text>
              {access === 'ask' && (
                <Pressable onPress={() => askForContacts().then(setAccess)} style={styles.note}>
                  <Text style={{ color: theme.accent, fontSize: 16 }}>Search your contacts</Text>
                  <Text style={[styles.sub, { color: theme.textMuted }]}>
                    Your contacts stay on your phone. Flow only saves the names you pick.
                  </Text>
                </Pressable>
              )}
              {access === 'none' && (
                <Pressable onPress={() => Linking.openSettings()} style={styles.note}>
                  <Text style={[styles.sub, { color: theme.textMuted }]}>
                    Flow can’t see your contacts. Tap to allow it in Settings, or type names above.
                  </Text>
                </Pressable>
              )}
              {(access === 'all' || access === 'limited') &&
                contactMatches.map((pc) => {
                  const c = { name: pc.name, contactId: pc.id };
                  return row(choiceKey(c), pc.name, chosenKeys.has(choiceKey(c)), () => toggle(c));
                })}
              {access === 'limited' && (
                <Pressable onPress={() => Linking.openSettings()} style={styles.note}>
                  <Text style={[styles.sub, { color: theme.textMuted }]}>
                    Flow can see only some of your contacts. Tap to change that in Settings.
                  </Text>
                </Pressable>
              )}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heading: { fontSize: 17, fontWeight: '600' },
  searchWrap: { padding: spacing.lg, paddingBottom: spacing.sm, gap: spacing.md },
  search: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontSize: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2 },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl * 2 },
  section: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  name: { fontSize: 16 },
  sub: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  addBtn: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2 },
  note: { paddingVertical: spacing.md, gap: 2 },
});
