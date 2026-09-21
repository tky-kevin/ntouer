import { useEffect, useRef, useState } from 'react';
import type { CampusEvent } from '../../packages/contracts';
import type { CustomPalette, Theme } from '../design-system/palette';
import {
  initializeCountdowns,
  readPreferences,
  savePreferences,
  type PreferencePort,
  type Preferences,
  type Shortcut,
} from './preferences';

export function usePreferences(storage: PreferencePort, events: CampusEvent[], today: string) {
  const [preferences, setPreferences] = useState(() =>
    initializeCountdowns(readPreferences(storage), events, today),
  );
  const initializedCountdowns = useRef(events.length > 0);
  const [storageFailed, setStorageFailed] = useState(false);
  useEffect(() => {
    if (!initializedCountdowns.current && events.length) {
      initializedCountdowns.current = true;
      setPreferences((value) => initializeCountdowns(value, events, today));
    }
  }, [events, today]);
  useEffect(() => {
    setStorageFailed(!savePreferences(storage, preferences));
  }, [storage, preferences]);
  return {
    preferences,
    storageFailed,
    setTheme: (theme: Theme) => setPreferences((value) => ({ ...value, theme })),
    saveCustom: (custom: CustomPalette) =>
      setPreferences((value) => ({ ...value, custom, theme: 'custom' })),
    saveShortcuts: (shortcuts: Shortcut[]) => setPreferences((value) => ({ ...value, shortcuts })),
    saveCountdowns: (selection: Pick<Preferences, 'countdowns' | 'primary'>) =>
      setPreferences((value) => ({ ...value, ...selection })),
  };
}
