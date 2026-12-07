import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import type { Place } from '@/lib/places';
import { useTheme } from '@/theme';

type Props = {
  places: (Place & { latitude: number; longitude: number })[];
  onOpen?: (id: string) => void;
  style?: StyleProp<ViewStyle>;
  close?: boolean;
};

/** The web preview has no Apple Maps: a plain stand-in listing the pins, so screens can be checked. */
export function PlacesMap({ places, onOpen, style }: Props) {
  const theme = useTheme();
  return (
    <View
      style={[styles.wrap, { borderColor: theme.border, backgroundColor: theme.surface }, style]}
      accessibilityLabel={`Map with ${places.length} ${places.length === 1 ? 'pin' : 'pins'}`}
    >
      <Text style={{ color: theme.textMuted, fontSize: 13 }}>Map (shows on the iPhone)</Text>
      {places.map((p) => (
        <Pressable key={p.id} onPress={() => onOpen?.(p.id)} accessibilityLabel={`Pin: ${p.name}`}>
          <Text style={{ color: theme.text, fontSize: 14 }}>📍 {p.name}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 12, gap: 6, justifyContent: 'center' },
});
