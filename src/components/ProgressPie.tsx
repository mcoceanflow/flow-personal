import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/theme';

type Props = {
  /** 0 to 1. */
  progress: number;
  size?: number;
};

/**
 * A small pie that fills clockwise from 12 o'clock, drawn with plain views (no SVG library,
 * so it ships over the air). Each half of the circle is a clipped half-disc rotated into view.
 */
export function ProgressPie({ progress, size = 24 }: Props) {
  const theme = useTheme();
  const p = Math.min(1, Math.max(0, progress));
  const deg = p * 360;
  const half = size / 2;
  const inner = size - 4; // leave room for the ring
  const r = inner / 2;

  return (
    <View
      style={[styles.ring, { width: size, height: size, borderRadius: half, borderColor: theme.accent }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(p * 100) }}
    >
      <View style={{ width: inner, height: inner, borderRadius: r, overflow: 'hidden' }}>
        {/* Right half: a disc whose left half is filled, rotated round into view (0-180°). */}
        <View style={[styles.clip, { left: r, width: r, height: inner }]}>
          <View
            style={[
              styles.disc,
              { left: -r, width: inner, height: inner, transform: [{ rotate: `${Math.min(deg, 180)}deg` }] },
            ]}
          >
            <View style={{ width: r, height: inner, backgroundColor: theme.accent }} />
          </View>
        </View>
        {/* Left half: a disc whose right half is filled, rotated in for 180-360°. */}
        <View style={[styles.clip, { left: 0, width: r, height: inner }]}>
          <View
            style={[
              styles.disc,
              { left: 0, width: inner, height: inner, transform: [{ rotate: `${Math.max(0, deg - 180)}deg` }] },
            ]}
          >
            <View style={{ marginLeft: r, width: r, height: inner, backgroundColor: theme.accent }} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  clip: { position: 'absolute', top: 0, overflow: 'hidden' },
  disc: { position: 'absolute', top: 0 },
});
