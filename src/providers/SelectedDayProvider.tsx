import { createContext, useCallback, useContext, useRef, type PropsWithChildren } from 'react';

type Picked = { day: string; seq: number };

type SelectedDayState = {
  /** The Calendar calls this when you pick a day (tap, scroll or month arrows). */
  pickDay: (day: string) => void;
  /** The last day picked on the Calendar, and a counter that goes up with every pick. */
  lastPicked: () => Picked | null;
};

const SelectedDayContext = createContext<SelectedDayState | null>(null);

/**
 * Carries the day picked on the Calendar over to the Tasks tab, so switching tabs shows that
 * day's tasks. A ref, not state: nothing needs to re-render when it changes; Tasks reads it when
 * it comes into view.
 */
export function SelectedDayProvider({ children }: PropsWithChildren) {
  const picked = useRef<Picked | null>(null);
  const pickDay = useCallback((day: string) => {
    picked.current = { day, seq: (picked.current?.seq ?? 0) + 1 };
  }, []);
  const lastPicked = useCallback(() => picked.current, []);
  return <SelectedDayContext.Provider value={{ pickDay, lastPicked }}>{children}</SelectedDayContext.Provider>;
}

export function useSelectedDay(): SelectedDayState {
  const ctx = useContext(SelectedDayContext);
  if (!ctx) throw new Error('useSelectedDay must be used inside SelectedDayProvider');
  return ctx;
}
