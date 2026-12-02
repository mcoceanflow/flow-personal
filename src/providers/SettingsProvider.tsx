import 'expo-sqlite/localStorage/install';
import { createContext, useCallback, useContext, useMemo, useState, type PropsWithChildren } from 'react';
import { setDayRolloverHour } from '@/lib/dates';

/**
 * App settings, kept on this device (no account data, so no database needed).
 * Add new settings to `Settings` with a default; old saved values merge over the defaults.
 */
export type Settings = {
  /** Hour (0-6) when a new day starts; 0 = midnight. */
  dayRolloverHour: number;
};

const DEFAULTS: Settings = { dayRolloverHour: 0 };
const STORAGE_KEY = 'flow.settings';

export const ROLLOVER_HOURS = [0, 1, 2, 3, 4, 5, 6];

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    const merged = { ...DEFAULTS, ...saved };
    if (!ROLLOVER_HOURS.includes(merged.dayRolloverHour)) merged.dayRolloverHour = 0;
    return merged;
  } catch {
    return DEFAULTS;
  }
}

// Apply the saved rollover before anything renders, so the very first screen shows the right day.
const initial = load();
setDayRolloverHour(initial.dayRolloverHour);

type Ctx = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
};

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: PropsWithChildren) {
  const [settings, setSettings] = useState<Settings>(initial);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      setDayRolloverHour(next.dayRolloverHour);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Storage failing only means the setting won't survive a restart.
      }
      return next;
    });
  }, []);

  const value = useMemo(() => ({ settings, update }), [settings, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): Ctx {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>');
  return ctx;
}
