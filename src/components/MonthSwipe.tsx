import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { swipeMonthStep } from '@/lib/events';

type Props = {
  /** Move by one month: +1 = next (drag up), -1 = previous (drag down). */
  onStep: (n: 1 | -1) => void;
  children: ReactNode;
};

/**
 * Drag the month grid up for the next month and down for the previous one. The grid follows
 * your finger a little, then slides out and the new month slides in. Taps on days still work:
 * the drag only takes over once your finger has moved up or down.
 */
export function MonthSwipe({ onStep, children }: Props) {
  const [y] = useState(() => new Animated.Value(0));
  const [opacity] = useState(() =>
    y.interpolate({ inputRange: [-120, 0, 120], outputRange: [0.2, 1, 0.2], extrapolate: 'clamp' }),
  );
  // The latest onStep for the gesture callbacks, which outlive a single render.
  const latest = useRef(onStep);
  useEffect(() => {
    latest.current = onStep;
  });

  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetY: [-12, 12],
    failOffsetX: [-24, 24],
    cancelsJSResponder: true, // a drag isn't also a tap on a day
    onUpdate: (e) => y.setValue(e.translationY * 0.5),
    onDeactivate: (e) => {
      const step = swipeMonthStep(e.translationY, e.velocityY);
      if (step === 0) {
        Animated.spring(y, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
        return;
      }
      // Out the way you dragged, switch month, in from the other side.
      Animated.timing(y, {
        toValue: step === 1 ? -120 : 120,
        duration: 110,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }).start(() => {
        latest.current(step);
        y.setValue(step === 1 ? 120 : -120);
        Animated.timing(y, {
          toValue: 0,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start();
      });
    },
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={{ transform: [{ translateY: y }], opacity }}>{children}</Animated.View>
    </GestureDetector>
  );
}
