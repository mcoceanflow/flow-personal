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
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type ViewProps,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Task } from '@/lib/types';
import { spacing } from '@/theme';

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
};

type Api = {
  start: (id: string, sectionKey: string, index: number, items: Task[]) => void;
  isDragging: (id: string) => boolean;
  grant: () => void;
  move: (dy: number) => void;
  finish: () => void;
  /** Called when the finger lifts; ends a drag that never moved. */
  releaseIfIdle: (id: string) => void;
  setHeight: (id: string, height: number) => void;
};

type Ctx = { drag: Drag | null; dy: Animated.Value; api: Api };

const ReorderContext = createContext<Ctx | null>(null);

function useReorder(): Ctx {
  const ctx = useContext(ReorderContext);
  if (!ctx) throw new Error('Reorder components must be inside <ReorderProvider>');
  return ctx;
}

function haptic(kind: 'lift' | 'step') {
  if (Platform.OS === 'web') return;
  if (kind === 'lift') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  else Haptics.selectionAsync();
}

type ProviderProps = PropsWithChildren<{
  /** Called once on release, when the task actually moved. */
  onMove: (items: Task[], from: number, to: number) => void;
}>;

/**
 * Press-and-hold-to-drag reordering, built on PanResponder + Animated (no native
 * modules, so it ships over the air). One drag at a time:
 *  - a long press on a row calls `start`,
 *  - the row's ReorderRow then claims the finger's movement and follows it,
 *  - rows in between slide out of the way,
 *  - on release `onMove` reports the new index.
 */
export function ReorderProvider({ children, onMove }: ProviderProps) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const [dy] = useState(() => new Animated.Value(0));
  const dragRef = useRef<Drag | null>(null);
  const itemsRef = useRef<Task[]>([]);
  const heights = useRef(new Map<string, number>());
  const granted = useRef(false);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  const api = useMemo<Api>(() => {
    const update = (next: Drag | null) => {
      dragRef.current = next;
      setDrag(next);
    };
    const heightOf = (id: string, fallback: number) => (heights.current.get(id) ?? fallback) + GAP;

    const finish = () => {
      const d = dragRef.current;
      if (!d) return;
      if (d.to !== d.from) onMoveRef.current(itemsRef.current, d.from, d.to);
      granted.current = false;
      update(null);
    };

    return {
      start(id, sectionKey, index, items) {
        if (dragRef.current) return;
        // Only reorder among tasks with the same due date, since lists are grouped by date.
        const due = items[index].due_date;
        let lo = index;
        let hi = index;
        while (lo > 0 && items[lo - 1].due_date === due) lo--;
        while (hi < items.length - 1 && items[hi + 1].due_date === due) hi++;
        if (lo === hi) return; // nothing to swap with
        itemsRef.current = items;
        granted.current = false;
        haptic('lift');
        update({ id, sectionKey, from: index, to: index, lo, hi, height: heights.current.get(id) ?? 48 });
      },
      isDragging: (id) => dragRef.current?.id === id,
      grant() {
        granted.current = true;
      },
      move(offset) {
        const d = dragRef.current;
        if (!d) return;
        dy.setValue(offset);
        const items = itemsRef.current;
        let to = d.from;
        let acc = 0;
        if (offset > 0) {
          for (let i = d.from + 1; i <= d.hi; i++) {
            const h = heightOf(items[i].id, d.height);
            if (offset > acc + h / 2) {
              to = i;
              acc += h;
            } else break;
          }
        } else {
          for (let i = d.from - 1; i >= d.lo; i--) {
            const h = heightOf(items[i].id, d.height);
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
      finish,
      releaseIfIdle(id) {
        // The finger lifting also ends the press when the drag takes over the touch,
        // so wait a tick and only cancel if the drag never actually started moving.
        setTimeout(() => {
          if (dragRef.current?.id === id && !granted.current) finish();
        }, 0);
      },
      setHeight(id, height) {
        heights.current.set(id, height);
      },
    };
  }, [dy]);

  // Snap back to rest in the same frame the reordered list renders.
  useLayoutEffect(() => {
    if (!drag) dy.setValue(0);
  }, [drag, dy]);

  const value = useMemo(() => ({ drag, dy, api }), [drag, dy, api]);
  return <ReorderContext.Provider value={value}>{children}</ReorderContext.Provider>;
}

/** True while a row is picked up (the list should stop scrolling). */
export function useIsDragging(): boolean {
  return useReorder().drag !== null;
}

/** Hooks for the row's own long press (start) and press-out (cancel if it never moved). */
export function useReorderPress(id: string, sectionKey: string, index: number, items: Task[]) {
  const { api } = useReorder();
  return {
    onLongPress: () => api.start(id, sectionKey, index, items),
    onPressOut: () => api.releaseIfIdle(id),
  };
}

type RowProps = {
  id: string;
  sectionKey: string;
  index: number;
  children: ReactNode;
};

/** Wraps a row so it can be dragged (once long-pressed) and slide aside for other rows. */
export function ReorderRow({ id, sectionKey, index, children }: RowProps) {
  const { drag, dy, api } = useReorder();
  const [shift] = useState(() => new Animated.Value(0));

  // Rows are keyed by task id, so `id` never changes for a mounted row.
  const [responder] = useState(() =>
    PanResponder.create({
      // Take over the finger's movement only while this row has been picked up.
      onMoveShouldSetPanResponderCapture: () => api.isDragging(id),
      onPanResponderGrant: () => api.grant(),
      onPanResponderMove: (_, g) => api.move(g.dy),
      onPanResponderRelease: () => api.finish(),
      onPanResponderTerminate: () => api.finish(),
      onPanResponderTerminationRequest: () => false,
    }),
  );

  const active = drag?.id === id;
  let target = 0;
  if (drag && !active && drag.sectionKey === sectionKey) {
    const amount = drag.height + GAP;
    if (drag.from < drag.to && index > drag.from && index <= drag.to) target = -amount;
    else if (drag.to < drag.from && index >= drag.to && index < drag.from) target = amount;
  }

  useEffect(() => {
    if (!drag) return;
    Animated.timing(shift, { toValue: target, duration: 140, useNativeDriver: true }).start();
  }, [drag, target, shift]);

  useLayoutEffect(() => {
    if (!drag) {
      shift.stopAnimation();
      shift.setValue(0);
    }
  }, [drag, shift]);

  const onLayout = (e: LayoutChangeEvent) => {
    if (!drag) api.setHeight(id, e.nativeEvent.layout.height);
  };

  return (
    <Animated.View
      {...responder.panHandlers}
      onLayout={onLayout}
      style={[
        { transform: [{ translateY: active ? dy : shift }, { scale: active ? 1.02 : 1 }] },
        active && styles.lifted,
      ]}
    >
      {children}
    </Animated.View>
  );
}

type CellProps = ViewProps & { cellKey: string; index?: number; item?: unknown };

/**
 * List cell that draws the dragged row above its neighbours. Pass as the list's
 * CellRendererComponent. (SectionList cell keys look like "<section>:<task id>".)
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
  lifted: {
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  cellOnTop: { zIndex: 10, elevation: 10 },
});
