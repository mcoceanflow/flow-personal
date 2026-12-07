import { Alert, Platform } from 'react-native';

export type Scope = 'one' | 'future';

/**
 * For a repeating event: does a change or delete apply to just this one, or this and all
 * future ones (like the iPhone Calendar)? Resolves null if cancelled.
 */
export function askScope(action: 'save' | 'delete', title: string): Promise<Scope | null> {
  // The web preview has no alert dialogs; treat it as "just this one", unless the screen checks
  // set window.__flowFakeScope to answer 'future' (or null for Cancel).
  if (Platform.OS === 'web') {
    const fake = globalThis as { __flowFakeScope?: Scope | null };
    return Promise.resolve('__flowFakeScope' in fake ? (fake.__flowFakeScope ?? null) : 'one');
  }
  const del = action === 'delete';
  return new Promise((resolve) => {
    Alert.alert(
      del ? `Delete "${title}"?` : 'Save changes',
      'This is a repeating event.',
      [
        {
          text: del ? 'Delete this event only' : 'This event only',
          style: del ? 'destructive' : 'default',
          onPress: () => resolve('one'),
        },
        {
          text: del ? 'Delete all future events' : 'All future events',
          style: del ? 'destructive' : 'default',
          onPress: () => resolve('future'),
        },
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}
