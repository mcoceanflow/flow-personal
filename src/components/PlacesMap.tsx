import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { AppleMaps } from 'expo-maps';
import { cameraFor, type Place } from '@/lib/places';
import { useTheme } from '@/theme';

type Props = {
  /** Places that are on the map (have coordinates). */
  places: (Place & { latitude: number; longitude: number })[];
  /** Tap a pin (iPhone with iOS 18 or later). */
  onOpen?: (id: string) => void;
  style?: StyleProp<ViewStyle>;
  /** A single place: zoom in close. */
  close?: boolean;
};

/** Apple Maps with a pin for each place. */
export function PlacesMap({ places, onOpen, style, close }: Props) {
  const theme = useTheme();
  const camera = cameraFor(places);
  return (
    <View style={[styles.wrap, { borderColor: theme.border }, style]}>
      <AppleMaps.View
        style={StyleSheet.absoluteFill}
        cameraPosition={camera ? { ...camera, zoom: close ? 15 : camera.zoom } : undefined}
        markers={places.map((p) => ({
          id: p.id,
          title: p.name,
          tintColor: theme.accent,
          coordinates: { latitude: p.latitude, longitude: p.longitude },
        }))}
        uiSettings={{ compassEnabled: false, myLocationButtonEnabled: false, togglePitchEnabled: false }}
        onMarkerClick={(m) => {
          if (m.id && onOpen) onOpen(m.id);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
});
