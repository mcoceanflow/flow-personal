import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import {
  Animated,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type ViewInstance,
} from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { spacing } from '@/theme';

/** What the list hands in: rows only move among neighbours with the same `group` (date). */
export type ReorderItem = { id: string; group: string | null };

/** Space between rows (the day list's ItemSeparator). */
const GAP = spacing.sm;

/** How long to hold before a row lifts. */
const HOLD_MS = 350;

/** Auto-scroll: how close to the list's top/bottom edge (pt) starts it, and its top speed (pt/frame). */
const EDGE = 80;
const MAX_SPEED = 14;

/** A ScrollView or SectionList the drag can scroll. Duck-typed so either can register. */
type ScrollViewLike = {
  scrollTo: (options: { x?: number; y?: number; animated?: boolean }) => void;
  getNativeScrollRef?: () => ViewInstance | null;
};
type Scrollable = ScrollViewLike | { getScrollResponder: () => ScrollViewLike | null | undefined };

function scrollViewOf(s: Scrollable | null): ScrollViewLike | null {
  if (!s) return null;
  if ('getScrollResponder' in s) return s.getScrollResponder() ?? null;
  return s;
}

type Drag = {
  id: string;
  sectionKey: string;
  from: number;
  to: number;
  /** Rows the task may move between (same group), inclusive. */
  lo: number;
  hi: number;
  height: number;
  /** Space between rows in this list. */
  gap: number;
};

/** Floating copy of the picked-up row, drawn above the whole screen. */
type Ghost = { top: number; left: number; width: number; content: ReactNode };

type RowEntry = { view: ViewInstance | null; content: ReactNode };

type Api = {
  /** `touchY`: where the finger is within the handle, to track it on screen for auto-scroll. */
  start: (
    id: string,
    sectionKey: string,
    index: number,
    items: ReorderItem[],
    gap: number,
    touchY: number,
  ) => void;
  move: (dy: number) => void;
  release: () => void;
  register: (id: string, entry: RowEntry) => void;
  unregister: (id: string) => void;
  setHeight: (id: string, height: number) => void;
  setScroller: (s: Scrollable | null) => void;
  onScroll: (y: number) => void;
  onContentHeight: (h: number) => void;
};

type Ctx = { drag: Drag | null; ghostShown: boolean; api: Api; justDragged: () => boolean };

const ReorderContext = createContext<Ctx | null>(null);

/** True inside the floating copy, so its handles render without live gestures. */
const GhostContext = createContext(false);

function useReorder(): Ctx {
  const ctx = useContext(ReorderContext);
  if (!ctx) throw new Error('Reorder components must be inside <ReorderProvider>');
  return ctx;
}

function haptic(kind: 'lift' | 'step' | 'drop') {
  if (Platform.OS === 'web') return;
  if (kind === 'lift') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  else if (kind === 'drop') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  else Haptics.selectionAsync();
}

type ProviderProps = PropsWithChildren<{
  /** Called once on release, when the row actually moved. */
  onMove: (items: ReorderItem[], from: number, to: number) => void;
}>;

/**
 * Press-and-hold-to-drag reordering. The gesture itself is native (react-native-gesture-handler):
 * after a 350 ms hold the phone hands the finger to the drag, so the list can't scroll and a
 * sheet can't be pulled closed underneath it. One drag at a time:
 *  - holding a ReorderHandle starts it: the row is measured and a floating copy (the "ghost")
 *    is drawn above everything, while the real row becomes an empty slot,
 *  - the ghost follows the finger and rows in between slide out of the way,
 *  - on release the ghost glides into its new slot, then `onMove` reports the new index.
 */
export function ReorderProvider({ children, onMove }: ProviderProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [dy] = useState(() => new Animated.Value(0));
  const rootRef = useRef<ViewInstance>(null);
  const dragRef = useRef<Drag | null>(null);
  const itemsRef = useRef<ReorderItem[]>([]);
  const rows = useRef(new Map<string, RowEntry>());
  const heights = useRef(new Map<string, number>());
  const settling = useRef(false);
  // Auto-scroll state: the list being dragged in, where it is on screen, and how far it has moved.
  const scroller = useRef<Scrollable | null>(null);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  const viewport = useRef<{ top: number; height: number } | null>(null);
  const startScrollY = useRef(0);
  const fingerStartY = useRef<number | null>(null); // finger's on-screen y when the drag began
  const lastOffset = useRef(0); // finger movement since then
  const speed = useRef(0);
  const frame = useRef<number | null>(null);
  /** When the last drag ended, so the tap that ends a drag doesn't also open the row. */
  const lastDragEnd = useRef(0);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  const api = useMemo<Api>(() => {
    const update = (next: Drag | null) => {
      dragRef.current = next;
      setDrag(next);
    };
    const heightOf = (id: string, d: Drag) => (heights.current.get(id) ?? d.height) + d.gap;
    const scrolled = () => scrollY.current - startScrollY.current;

    // Which slot the row is over: finger movement plus however far the list has scrolled.
    const retarget = () => {
      const d = dragRef.current;
      if (!d || settling.current) return;
      const offset = lastOffset.current + scrolled();
      const items = itemsRef.current;
      let to = d.from;
      let acc = 0;
      if (offset > 0) {
        for (let i = d.from + 1; i <= d.hi; i++) {
          const h = heightOf(items[i].id, d);
          if (offset > acc + h / 2) {
            to = i;
            acc += h;
          } else break;
        }
      } else {
        for (let i = d.from - 1; i >= d.lo; i--) {
          const h = heightOf(items[i].id, d);
          if (-offset > acc + h / 2) {
            to = i;
            acc += h;
          } else break;
        }
      }
      if (to !== d.to) {
        haptic('step');
        update({ ...d, to });
      }
    };

    const stopAutoScroll = () => {
      speed.current = 0;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    };

    // Each frame while the finger is near an edge, scroll the list a little and re-check the slot.
    const tick = () => {
      frame.current = null;
      const sv = scrollViewOf(scroller.current);
      const vp = viewport.current;
      if (!dragRef.current || settling.current || !sv || !vp || speed.current === 0) return;
      const max = Math.max(0, contentHeight.current - vp.height);
      const next = Math.min(max, Math.max(0, scrollY.current + speed.current));
      if (next !== scrollY.current) {
        scrollY.current = next;
        sv.scrollTo({ y: next, animated: false });
        retarget();
      }
      frame.current = requestAnimationFrame(tick);
    };

    const updateAutoScroll = () => {
      const vp = viewport.current;
      if (!vp || fingerStartY.current === null) return;
      const y = fingerStartY.current + lastOffset.current;
      const fromTop = y - vp.top;
      const fromBottom = vp.top + vp.height - y;
      let v = 0;
      if (fromTop < EDGE) v = -MAX_SPEED * Math.min(1, (EDGE - fromTop) / EDGE);
      else if (fromBottom < EDGE) v = MAX_SPEED * Math.min(1, (EDGE - fromBottom) / EDGE);
      speed.current = v;
      if (v !== 0 && frame.current === null) frame.current = requestAnimationFrame(tick);
      if (v === 0) stopAutoScroll();
    };

    const end = () => {
      const d = dragRef.current;
      if (!d) return;
      if (d.to !== d.from) onMoveRef.current(itemsRef.current, d.from, d.to);
      settling.current = false;
      lastDragEnd.current = Date.now();
      viewport.current = null;
      fingerStartY.current = null;
      setGhost(null);
      update(null);
    };

    return {
      start(id, sectionKey, index, items, gap, touchY) {
        if (dragRef.current || !items[index]) return;
        // Only reorder among rows of the same group (date), since lists are ordered by date.
        const group = items[index].group;
        let lo = index;
        let hi = index;
        while (lo > 0 && items[lo - 1].group === group) lo--;
        while (hi < items.length - 1 && items[hi + 1].group === group) hi++;
        if (lo === hi) return; // nothing to swap with
        itemsRef.current = items;
        settling.current = false;
        lastOffset.current = 0;
        startScrollY.current = scrollY.current;
        fingerStartY.current = null;
        viewport.current = null;
        dy.setValue(0);
        haptic('lift');
        update({
          id,
          sectionKey,
          from: index,
          to: index,
          lo,
          hi,
          height: heights.current.get(id) ?? 48,
          gap,
        });

        // Measure the row and the screen area, then float a copy of the row above it all.
        const entry = rows.current.get(id);
        const root = rootRef.current;
        if (!entry?.view || !root) return;
        root.measureInWindow((rootX, rootY) => {
          entry.view?.measureInWindow((x, y, width) => {
            if (dragRef.current?.id !== id) return;
            fingerStartY.current = y + touchY;
            setGhost({ top: y - rootY, left: x - rootX, width, content: entry.content });
          });
        });
        // Where the scrolling list sits on screen, for auto-scroll near its edges.
        scrollViewOf(scroller.current)
          ?.getNativeScrollRef?.()
          ?.measureInWindow((_x, top, _w, height) => {
            if (dragRef.current?.id === id) viewport.current = { top, height };
          });
      },
      move(offset) {
        const d = dragRef.current;
        if (!d || settling.current) return;
        lastOffset.current = offset;
        dy.setValue(offset); // the floating copy follows the finger on screen
        retarget();
        updateAutoScroll();
      },
      release() {
        const d = dragRef.current;
        if (!d || settling.current) return;
        settling.current = true;
        stopAutoScroll();
        // Glide the floating row into the slot it's dropping into (allowing for any
        // auto-scroll since the drag began), then commit.
        const items = itemsRef.current;
        let target = -scrolled();
        if (d.to > d.from) for (let i = d.from + 1; i <= d.to; i++) target += heightOf(items[i].id, d);
        else for (let i = d.from - 1; i >= d.to; i--) target -= heightOf(items[i].id, d);
        haptic('drop');
        Animated.timing(dy, { toValue: target, duration: 150, useNativeDriver: false }).start(end);
      },
      register(id, entry) {
        rows.current.set(id, entry);
      },
      unregister(id) {
        rows.current.delete(id);
      },
      setHeight(id, height) {
        heights.current.set(id, height);
      },
      setScroller(sc) {
        scroller.current = sc;
      },
      onScroll(y) {
        // Ignore the list's own scroll reports mid-drag; auto-scroll keeps its own count.
        if (!dragRef.current) scrollY.current = y;
      },
      onContentHeight(h) {
        contentHeight.current = h;
      },
    };
  }, [dy]);

  const justDragged = useMemo(
    () => () => dragRef.current !== null || Date.now() - lastDragEnd.current < 400,
    [],
  );
  const value = useMemo(
    () => ({ drag, ghostShown: ghost !== null, api, justDragged }),
    [drag, ghost, api, justDragged],
  );

  return (
    <ReorderContext.Provider value={value}>
      <View ref={rootRef} style={styles.root} collapsable={false}>
        {children}
        {ghost && (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ghost,
              { top: ghost.top, left: ghost.left, width: ghost.width, transform: [{ translateY: dy }] },
            ]}
          >
            <GhostContext.Provider value={true}>{ghost.content}</GhostContext.Provider>
          </Animated.View>
        )}
      </View>
    </ReorderContext.Provider>
  );
}

/**
 * Wraps a row's tap handler so the touch that ends a drag isn't also taken as a tap.
 * Safe outside a ReorderProvider (then it just passes the tap through).
 */
export function useTapUnlessDragged<A extends unknown[]>(onPress: ((...args: A) => void) | undefined) {
  const ctx = useContext(ReorderContext);
  if (!onPress) return undefined;
  return (...args: A) => {
    if (ctx?.justDragged()) return;
    onPress(...args);
  };
}

/** True while a row is picked up (the list should stop scrolling). */
export function useIsDragging(): boolean {
  return useReorder().drag !== null;
}

/**
 * Turns off pull-down-to-close on the current sheet while a row is held. Belt and braces:
 * the native drag already keeps the finger, this also stops the sheet's own bounce.
 */
export function HoldSheetWhileDragging() {
  const dragging = useIsDragging();
  return <Stack.Screen options={{ gestureEnabled: !dragging }} />;
}

/**
 * Props for the list rows are dragged in (a ScrollView or SectionList), so a drag held near
 * its top or bottom edge scrolls it. Pass `attach` as the list's ref and spread `listProps` onto it.
 */
export function useReorderScroller() {
  const { api } = useReorder();
  return useMemo(
    () => ({
      attach: (instance: unknown) => api.setScroller((instance as Scrollable | null) ?? null),
      listProps: {
        onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => api.onScroll(e.nativeEvent.contentOffset.y),
        onContentSizeChange: (_w: number, h: number) => api.onContentHeight(h),
        scrollEventThrottle: 16,
      },
    }),
    [api],
  );
}

/** A ScrollView that holds still while a row inside it is dragged, and scrolls at the edges. */
export function ReorderScrollView(props: ScrollViewProps) {
  const dragging = useIsDragging();
  const { attach, listProps } = useReorderScroller();
  return (
    <ScrollView
      {...props}
      {...listProps}
      ref={attach}
      scrollEnabled={!dragging}
      canCancelContentTouches={!dragging}
    />
  );
}

type HandleProps = {
  id: string;
  sectionKey: string;
  index: number;
  items: ReorderItem[];
  /** Space between rows in this list (the day list's separator by default). */
  gap?: number;
  /** The part of the row you press and hold. Must be a single view. */
  children: ReactNode;
};

/**
 * The press-and-hold area of a row. After a 350 ms hold it picks the row up; moving the finger
 * drags it. Taps and quick swipes pass through to the row as usual.
 */
export function ReorderHandle({ id, sectionKey, index, items, gap = GAP, children }: HandleProps) {
  const { api } = useReorder();
  const inGhost = useContext(GhostContext);
  // Latest values for the gesture callbacks, which outlive a single render.
  const latest = useRef({ id, sectionKey, index, items, gap });
  useEffect(() => {
    latest.current = { id, sectionKey, index, items, gap };
  });

  const pan = usePanGesture({
    activateAfterLongPress: HOLD_MS,
    runOnJS: true,
    cancelsJSResponder: true, // the row's own tap/swipe is cancelled once the drag takes over
    onActivate: (e) => {
      const l = latest.current;
      api.start(l.id, l.sectionKey, l.index, l.items, l.gap, e.y);
    },
    onUpdate: (e) => api.move(e.translationY),
    onFinalize: () => api.release(),
  });

  if (inGhost) return <>{children}</>;
  return <GestureDetector gesture={pan}>{children}</GestureDetector>;
}

type RowProps = {
  id: string;
  sectionKey: string;
  index: number;
  children: ReactNode;
};

/** Wraps a whole row (handle plus anything under it) so it can slide aside and be measured. */
export function ReorderRow({ id, sectionKey, index, children }: RowProps) {
  const { drag, ghostShown, api } = useReorder();
  const [shift] = useState(() => new Animated.Value(0));
  const viewRef = useRef<ViewInstance>(null);

  // Keep the provider's copy of this row's content fresh, for the floating ghost.
  useEffect(() => {
    api.register(id, { view: viewRef.current, content: children });
  });
  useEffect(() => () => api.unregister(id), [api, id]);

  const active = drag?.id === id;
  let target = 0;
  if (drag && !active && drag.sectionKey === sectionKey) {
    const amount = drag.height + drag.gap;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) target = -amount;
    else if (drag.to < drag.from && index >= drag.to && index < drag.from) target = amount;
  }

  useEffect(() => {
    if (!drag) return;
    // JS-driven on purpose: a native-driven slide leaves iOS's own record of the row's
    // position out of date after it resets, which made the next pick-up jump.
    Animated.timing(shift, { toValue: target, duration: 140, useNativeDriver: false }).start();
  }, [drag, target, shift]);

  // Snap back to rest in the same frame the reordered list renders.
  useLayoutEffect(() => {
    if (!drag) {
      shift.stopAnimation();
      shift.setValue(0);
    }
  }, [drag, shift]);

  const onLayout = (e: LayoutChangeEvent) => {
    if (!drag) api.setHeight(id, e.nativeEvent.layout.height);
  };

  // The outer view never moves, so measuring it always gives the row's true resting spot;
  // only the inner view slides aside for other rows.
  return (
    <View ref={viewRef} collapsable={false} onLayout={onLayout}>
      <Animated.View
        // While picked up, the real row is an empty slot; the floating copy is what you see.
        style={{ transform: [{ translateY: shift }], opacity: active && ghostShown ? 0 : 1 }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  ghost: {
    position: 'absolute',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
});
