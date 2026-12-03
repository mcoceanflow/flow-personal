import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  LayoutAnimation,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type PanResponderInstance,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { radius, useTheme } from '@/theme';

const ACTION_WIDTH = 88;

/** Only one row stays open at a time; opening a new one closes the last. */
const openRow: { current: SwipeController | null } = { current: null };

function haptic(kind: 'tick' | 'done') {
  if (Platform.OS === 'web') return;
  if (kind === 'tick') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  else Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
}

/**
 * Gesture + animation state for one row. Lives outside React so the responder
 * is created once and always reads the latest props via `update()`.
 */
class SwipeController {
  readonly translateX = new Animated.Value(0);
  readonly responder: PanResponderInstance;
  private offset = 0; // resting position: 0 (closed) or -ACTION_WIDTH (open)
  private pastThreshold = false;
  private fullSwipe = 200;
  private onDelete: () => void = () => {};
  private confirm: (() => Promise<'delete' | 'keep'>) | undefined;

  constructor() {
    this.responder = PanResponder.create({
      // While open, the first tap on the row just closes it instead of opening the task.
      onStartShouldSetPanResponderCapture: () => this.isOpen,
      // Claim only clearly horizontal drags, so vertical scrolling still works.
      onMoveShouldSetPanResponderCapture: (_, g) =>
        Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5 && (g.dx < 0 || this.isOpen),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (openRow.current && openRow.current !== this) openRow.current.close();
        this.translateX.stopAnimation();
        this.pastThreshold = false;
      },
      onPanResponderMove: (_, g) => {
        const x = Math.min(0, this.offset + g.dx);
        this.translateX.setValue(x);
        const past = -x > this.fullSwipe;
        if (past !== this.pastThreshold) {
          this.pastThreshold = past;
          haptic('tick');
        }
      },
      onPanResponderRelease: (_, g) => {
        const x = this.offset + g.dx;
        const isTap = Math.abs(g.dx) < 5 && Math.abs(g.dy) < 5;
        if (isTap) this.close();
        else if (-x > this.fullSwipe) this.remove();
        else if (-x > ACTION_WIDTH / 2 || g.vx < -0.5) this.open();
        else this.close();
      },
      onPanResponderTerminate: () => this.settle(this.offset),
    });
  }

  get isOpen() {
    return this.offset !== 0;
  }

  update(fullSwipe: number, onDelete: () => void, confirm?: () => Promise<'delete' | 'keep'>) {
    this.fullSwipe = fullSwipe;
    this.onDelete = onDelete;
    this.confirm = confirm;
  }

  private settle(to: number) {
    this.offset = to;
    Animated.spring(this.translateX, { toValue: to, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
  }

  open() {
    this.settle(-ACTION_WIDTH);
    openRow.current = this;
  }

  close() {
    this.settle(0);
    if (openRow.current === this) openRow.current = null;
  }

  async remove() {
    if (this.confirm) {
      // Hold the row open while the question is up; only slide it away if they choose Delete.
      this.settle(-ACTION_WIDTH);
      const choice = await this.confirm();
      if (choice !== 'delete') {
        this.close();
        return;
      }
    }
    haptic('done');
    if (openRow.current === this) openRow.current = null;
    Animated.timing(this.translateX, {
      toValue: -this.fullSwipe * 3,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      this.onDelete();
    });
  }

  detach() {
    if (openRow.current === this) openRow.current = null;
  }
}

type Props = {
  children: ReactNode;
  onDelete: () => void;
  /**
   * Optional question before deleting (e.g. "Stop repeating or delete history?"). Resolve
   * 'delete' to go ahead, 'keep' to close the row.
   */
  confirm?: () => Promise<'delete' | 'keep'>;
  /** Used for the accessibility label, e.g. the task title. */
  label: string;
};

/**
 * iOS Mail–style swipe: drag left to reveal a red Delete button and tap it, or keep
 * dragging past halfway to delete in one motion. Built on PanResponder + Animated
 * (no native modules), so it ships over the air.
 */
export function SwipeToDelete({ children, onDelete, confirm, label }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const [swipe] = useState(() => new SwipeController());

  useEffect(() => {
    swipe.update(width * 0.5, onDelete, confirm);
  }, [swipe, width, onDelete, confirm]);
  useEffect(() => () => swipe.detach(), [swipe]);

  // The red area stretches as you drag, like Mail.
  const actionWidth = swipe.translateX.interpolate({
    inputRange: [-width, -ACTION_WIDTH, 0],
    outputRange: [width, ACTION_WIDTH, ACTION_WIDTH],
    extrapolate: 'clamp',
  });

  // Hide the red layer at rest so its rounded corners don't show around the row's edges.
  const actionOpacity = swipe.translateX.interpolate({
    inputRange: [-2, 0],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.container}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: theme.danger, opacity: actionOpacity }]}>
        <Pressable
          onPress={() => swipe.remove()}
          accessibilityRole="button"
          accessibilityLabel={`Delete "${label}"`}
          style={styles.actionHit}
        >
          <Animated.View style={[styles.action, { width: actionWidth }]}>
            <Text style={styles.actionText}>Delete</Text>
          </Animated.View>
        </Pressable>
      </Animated.View>

      <Animated.View
        {...swipe.responder.panHandlers}
        style={{ transform: [{ translateX: swipe.translateX }] }}
        accessibilityActions={[{ name: 'delete', label: 'Delete' }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'delete') swipe.remove();
        }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: radius.md, overflow: 'hidden' },
  actionHit: { position: 'absolute', top: 0, bottom: 0, right: 0 },
  action: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
  actionText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    width: ACTION_WIDTH,
    textAlign: 'center',
  },
});
