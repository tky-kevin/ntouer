import {
  defaultCustom,
  readCustom,
  themes,
  type CustomPalette,
  type Theme,
} from '../design-system/palette.ts';
import type { CampusEvent } from '../../packages/contracts/index.ts';

export const shortcuts = [
  { id: 'grades', label: '成績' },
  { id: 'timetable', label: '課表' },
  { id: 'calendar', label: '行事曆' },
  { id: 'settings', label: '外觀設定' },
  { id: 'system', label: '設計系統' },
] as const;
export type Shortcut = (typeof shortcuts)[number]['id'];
export type Preferences = {
  theme: Theme;
  custom: CustomPalette;
  countdowns: string[];
  primary: string;
  shortcuts: Shortcut[];
  countdownsInitialized?: boolean;
};
export type PreferencePort = {
  get(key: string): string | null;
  set(key: string, value: string): void;
};
export const PREFERENCES_KEY = 'ntouer.preferences.v1';

export function defaultPreferences(): Preferences {
  return {
    theme: 'harbor',
    custom: { ...defaultCustom },
    countdowns: ['midterm', 'add-drop'],
    primary: 'midterm',
    shortcuts: ['grades', 'timetable', 'calendar'],
    countdownsInitialized: false,
  };
}

export function parsePreferences(raw: string | null): Preferences {
  const defaults = defaultPreferences();
  try {
    const value: unknown = JSON.parse(raw || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return defaults;
    const s = value as Record<string, unknown>;
    return {
      theme:
        s.theme === 'custom' || themes.some((t) => t.id === s.theme)
          ? (s.theme as Theme)
          : defaults.theme,
      custom: readCustom(s.custom),
      countdowns: Array.isArray(s.countdowns)
        ? [
            ...new Set(
              s.countdowns.filter((id): id is string => typeof id === 'string' && id.length < 100),
            ),
          ]
        : defaults.countdowns,
      countdownsInitialized:
        typeof s.countdownsInitialized === 'boolean'
          ? s.countdownsInitialized
          : Array.isArray(s.countdowns),
      primary: typeof s.primary === 'string' ? s.primary : defaults.primary,
      shortcuts: Array.isArray(s.shortcuts)
        ? [
            ...new Set(
              s.shortcuts.filter((id): id is Shortcut => shortcuts.some((s) => s.id === id)),
            ),
          ].slice(0, 4)
        : defaults.shortcuts,
    };
  } catch {
    return defaults;
  }
}

export function readPreferences(storage: PreferencePort): Preferences {
  try {
    return parsePreferences(storage.get(PREFERENCES_KEY));
  } catch {
    return defaultPreferences();
  }
}

export function savePreferences(storage: PreferencePort, value: Preferences): boolean {
  try {
    storage.set(PREFERENCES_KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function initializeCountdowns(
  value: Preferences,
  events: CampusEvent[],
  today: string,
): Preferences {
  // v1 saved selections, including absent event IDs and empty lists, belong to the user.
  if (value.countdownsInitialized || !events.length) return value;
  if (!value.countdowns.length || value.countdowns.some((id) => events.some((e) => e.id === id)))
    return { ...value, countdownsInitialized: true };
  return {
    ...value,
    countdowns: events
      .filter((e) => e.date >= today)
      .slice(0, 2)
      .map((e) => e.id),
    primary: events.filter((e) => e.date >= today)[0]?.id || '',
    countdownsInitialized: true,
  };
}

export function countdownSelection(ids: string[], primary: string, events: CampusEvent[]) {
  const countdowns = [...new Set(ids)].filter((id) => events.some((e) => e.id === id));
  return { countdowns, primary: countdowns.includes(primary) ? primary : countdowns[0] || '' };
}
