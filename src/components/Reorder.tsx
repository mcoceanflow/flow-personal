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
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type LayoutChangeEvent,
  type ViewInstance,
  type ViewProps,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Stack } from 'expo-router';
import { spacing } from '@/theme';

/** What the list hands in: rows only move among neighbours with the same `group` (date). */
export type ReorderItem = { id: string; group: string | null };

/** Space between rows (the list's ItemSeparator). */
const GAP = spacing.sm;

type Drag = {
  id: string;
  sectionKey: string;
  from: number;
  to: number;
  /** Rows the task may move between (same due date), inclusive. */
  lo: number;
  hi: number;
  height: number;
  /** Space between rows in this list. */
  gap: number;
};

/** Floating copy of the picked-up row, drawn above the whole list. */
type Ghost = { top: number; left: number; width: number; content: ReactNode };

type RowEntry = { view: ViewInstance | null; content: ReactNode };

type Api = {
  start: (id: string, sectionKey: string, index: number, items: ReorderItem[], gap: number) => void;
  isDragging: (id: string) => boolean;
  grant: () => void;
  move: (dy: number) => void;
  release: () => void;
  /** Called when the finger lifts; ends a drag that never moved. */
  releaseIfIdle: (id: string) => void;
  register: (id: string, entry: RowEntry) => void;
  unregister: (id: string) => void;
  setHeight: (id: string, height: number) => void;
};

type Ctx = { drag: Drag | null; ghostShown: boolean; api: Api };

const ReorderContext = createContext<Ctx | null>(null);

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
  /** Called once on release, when the task actually moved. */
  onMove: (items: ReorderItem[], from: number, to: number) => void;
}>;

/**
 * Press-and-hold-to-drag reordering, built on PanResponder + Animated (no native
 * modules, so it ships over the air). One drag at a time:
 *  - a long press on a row calls `start`, which measures the row and draws a floating
 *    copy of it (the "ghost") above everything, while the real row becomes an empty slot,
 *  - the row's ReorderRow claims the finger's movement and the ghost follows it,
 *  - rows in between slide out of the way,
 *  - on release the ghost glides into its new slot, then `onMove` reports the new index.
 * Drawing the ghost outside the list keeps it on top on iOS, where a row inside the
 * list can end up underneath the rows after it.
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
  const granted = useRef(false);
  const settling = useRef(false);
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

    const end = () => {
      const d = dragRef.current;
      if (!d) return;
      if (d.to !== d.from) onMoveRef.current(itemsRef.current, d.from, d.to);
      granted.current = false;
      settling.current = false;
      setGhost(null);
      update(null);
    };

    return {
      start(id, sectionKey, index, items, gap) {
        if (dragRef.current) return;
        // Only reorder among rows with the same date, since lists are ordered by date.
        const group = items[index].group;
        let lo = index;
        let hi = index;
        while (lo > 0 && items[lo - 1].group === group) lo--;
        while (hi < items.length - 1 && items[hi + 1].group === group) hi++;
        if (lo === hi) return; // nothing to swap with
        itemsRef.current = items;
        granted.current = false;
        settling.current = false;
        dy.setValue(0);
        haptic('lift');
        update({ id, sectionKey, from: index, to: index, lo, hi, height: heights.current.get(id) ?? 48, gap });

        // Measure the row and the screen area, then float a copy of the row above the list.
        const entry = rows.current.get(id);
        const root = rootRef.current;
        if (!entry?.view || !root) return;
        root.measureInWindow((rootX, rootY) => {
          entry.view?.measureInWindow((x, y, width) => {
            if (dragRef.current?.id !== id) return;
            setGhost({ top: y - rootY, left: x - rootX, width, content: entry.content });
          });
        });
      },
      isDragging: (id) => dragRef.current?.id === id && !settling.current,
      grant() {
        granted.current = true;
      },
      move(offset) {
        const d = dragRef.current;
        if (!d || settling.current) return;
        dy.setValue(offset);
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
      },
      release() {
        const d = dragRef.current;
        if (!d || settling.current) return;
        settling.current = true;
        // Glide the floating row into the slot it's dropping into, then commit.
        const items = itemsRef.current;
        let target = 0;
        if (d.to > d.from) for (let i = d.from + 1; i <= d.to; i++) target += heightOf(items[i].id, d);
        else for (let i = d.from - 1; i >= d.to; i--) target -= heightOf(items[i].id, d);
        haptic('drop');
        Animated.timing(dy, { toValue: target, duration: 150, useNativeDriver: false }).start(end);
      },
      releaseIfIdle(id) {
        // The press also ends when the drag takes over the touch, so wait a tick and
        // only cancel if the finger lifted without the drag ever starting to move.
        setTimeout(() => {
          if (dragRef.current?.id === id && !granted.current && !settling.current) end();
        }, 0);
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
    };
  }, [dy]);

  const value = useMemo(() => ({ drag, ghostShown: ghost !== null, api }), [drag, ghost, api]);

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
            {ghost.content}
          </Animated.View>
        )}
      </View>
    </ReorderContext.Provider>
  );
}

/** True while a row is picked up (the list should stop scrolling). */
export function useIsDragging(): boolean {
  return useReorder().drag !== null;
}

/**
 * Turns off pull-down-to-close on the current sheet while a row is held, so dragging a row
 * down moves the row instead of the sheet. Render it anywhere inside the provider on a modal screen.
 */
export function HoldSheetWhileDragging() {
  const dragging = useIsDragging();
  return <Stack.Screen options={{ gestureEnabled: !dragging }} />;
}

/** A ScrollView that holds still while a row inside it is being dragged. */
export function ReorderScrollView(props: ScrollViewProps) {
  const dragging = useIsDragging();
  return <ScrollView {...props} scrollEnabled={!dragging} canCancelContentTouches={!dragging} />;
}

/** Hooks for the row's own long press (start) and press-out (cancel if it never moved). */
export function useReorderPress(
  id: string,
  sectionKey: string,
  index: number,
  items: ReorderItem[],
  /** Space between rows in this list (the day list's separator by default). */
  gap: number = GAP,
) {
  const { api } = useReorder();
  return {
    onLongPress: () => api.start(id, sectionKey, index, items, gap),
    onPressOut: () => api.releaseIfIdle(id),
  };
}

type RowProps = {
  id: string;
  sectionKey: string;
  index: number;
  children: ReactNode;
};

/** Wraps a row so it can be picked up (once long-pressed) and slide aside for other rows. */
export function ReorderRow({ id, sectionKey, index, children }: RowProps) {
  const { drag, ghostShown, api } = useReorder();
  const [shift] = useState(() => new Animated.Value(0));
  const viewRef = useRef<ViewInstance>(null);

  // Keep the provider's copy of this row's content fresh, for the floating ghost.
  useEffect(() => {
    api.register(id, { view: viewRef.current, content: children });
  });
  useEffect(() => () => api.unregister(id), [api, id]);

  // Rows are keyed by task id, so `id` never changes for a mounted row.
  const [responder] = useState(() =>
    PanResponder.create({
      // Take over the finger's movement only while this row has been picked up.
      onMoveShouldSetPanResponderCapture: () => api.isDragging(id),
      onPanResponderGrant: () => api.grant(),
      onPanResponderMove: (_, g) => api.move(g.dy),
      onPanResponderRelease: () => api.release(),
      onPanResponderTerminate: () => api.release(),
      onPanResponderTerminationRequest: () => false,
    }),
  );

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
    <View ref={viewRef} collapsable={false} onLayout={onLayout} {...responder.panHandlers}>
      <Animated.View
        // While picked up, the real row is an empty slot; the floating copy is what you see.
        style={{ transform: [{ translateY: shift }], opacity: active && ghostShown ? 0 : 1 }}
      >
        {children}
      </Animated.View>
    </View>
  );
}

type CellProps = ViewProps & { cellKey: string; index?: number; item?: unknown };

/**
 * List cell that keeps the picked-up row's slot above its neighbours (a fallback for
 * the moment before the floating copy appears). Pass as the list's CellRendererComponent.
 * (SectionList cell keys look like "<section>:<task id>".)
 */
export function ReorderCell({ cellKey, style, children, index: _index, item: _item, ...rest }: CellProps) {
  const { drag } = useReorder();
  const lifted = drag !== null && cellKey.endsWith(`:${drag.id}`);
  return (
    <View {...rest} style={[style, lifted && styles.cellOnTop]}>
      {children}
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
  cellOnTop: { zIndex: 10, elevation: 10 },
});
