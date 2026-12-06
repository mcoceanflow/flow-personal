/**
 * Reading the iPhone's contacts, only to pick people for events (and adding someone to them when
 * you ask). Flow never uploads the address
 * book: it searches it on the phone and saves just the name (and the contact's id) of someone
 * you pick.
 */
import { Platform } from 'react-native';
import { findNewContact, splitName } from './people';
import { Contact, ContactField, getPermissionsAsync, requestPermissionsAsync } from 'expo-contacts';

export type ContactsAccess = 'all' | 'limited' | 'none' | 'ask';
export type PhoneContact = { id: string; name: string };

/** The web preview has no address book. */
export const contactsSupported = Platform.OS !== 'web';

function toAccess(r: { granted: boolean; canAskAgain: boolean; accessPrivileges?: 'all' | 'limited' | 'none' }): ContactsAccess {
  if (r.granted) return r.accessPrivileges === 'limited' ? 'limited' : 'all';
  return r.canAskAgain ? 'ask' : 'none';
}

export async function contactsAccess(): Promise<ContactsAccess> {
  if (!contactsSupported) return 'none';
  return toAccess(await getPermissionsAsync());
}

/** Shows the iPhone's "Flow would like to access your contacts" prompt (once). */
export async function askForContacts(): Promise<ContactsAccess> {
  if (!contactsSupported) return 'none';
  return toAccess(await requestPermissionsAsync());
}

const FIELDS = [ContactField.FULL_NAME, ContactField.GIVEN_NAME, ContactField.FAMILY_NAME, ContactField.COMPANY] as const;

/** Contacts whose name matches `query` (or the first ones A-Z when it's empty). */
export async function searchContacts(query: string, limit = 40): Promise<PhoneContact[]> {
  if (!contactsSupported) return [];
  const q = query.trim();
  const rows = await Contact.getAllDetails(FIELDS, { ...(q ? { name: q } : {}), limit });
  return rows
    .map((c) => {
      const parts = [c.givenName, c.familyName].filter(Boolean).join(' ');
      return { id: c.id, name: (c.fullName || parts || c.company || '').trim() };
    })
    .filter((c) => c.name);
}

/**
 * Opens the iPhone's own "New Contact" form with the name filled in, so you can add a number
 * etc. and save it to your contacts. Returns 'cancelled', or 'added' with the new contact's id
 * when Flow can see it (it needs contacts access to find it; without, the contact is still saved).
 */
export async function addToPhoneContacts(name: string): Promise<{ status: 'cancelled' } | { status: 'added'; contactId: string | null }> {
  if (!contactsSupported) return { status: 'cancelled' };
  const canRead = async () => ['all', 'limited'].includes(await contactsAccess());
  const query = splitName(name).givenName;
  const before = (await canRead()) ? await searchContacts(query, 200).catch(() => []) : [];
  const saved = await Contact.presentCreateForm(splitName(name));
  if (!saved) return { status: 'cancelled' };
  if (!(await canRead())) return { status: 'added', contactId: null };
  const after = await searchContacts(query, 200).catch(() => []);
  return { status: 'added', contactId: findNewContact(before, after, name) };
}
