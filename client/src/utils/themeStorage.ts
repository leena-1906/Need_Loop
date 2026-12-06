export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type AccentColor = 'indigo' | 'violet' | 'blue';

export interface ThemePreferences {
  mode: ThemeMode;
  accent: AccentColor;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const GLOBAL_THEME_KEY = 'needloop_theme_prefs';
export const USER_THEME_KEY_PREFIX = 'needloop_theme_user_';

export const DEFAULT_THEME_PREFS: ThemePreferences = {
  mode: 'system',
  accent: 'indigo'
};

export function normalizeThemeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : DEFAULT_THEME_PREFS.mode;
}

export function normalizeAccentColor(value: unknown): AccentColor {
  return value === 'indigo' || value === 'violet' || value === 'blue'
    ? value
    : DEFAULT_THEME_PREFS.accent;
}

export function resolveThemeMode(mode: ThemeMode, systemPrefersDark: boolean): ResolvedTheme {
  if (mode === 'light') return 'light';
  if (mode === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

function parsePrefsJson(raw: string | null): ThemePreferences | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      mode: normalizeThemeMode((parsed as Record<string, unknown>).mode),
      accent: normalizeAccentColor((parsed as Record<string, unknown>).accent)
    };
  } catch {
    return null;
  }
}

export function readActiveThemePrefs(storage?: KeyValueStorage | null): ThemePreferences {
  if (!storage) return { ...DEFAULT_THEME_PREFS };
  try {
    return parsePrefsJson(storage.getItem(GLOBAL_THEME_KEY)) || { ...DEFAULT_THEME_PREFS };
  } catch {
    return { ...DEFAULT_THEME_PREFS };
  }
}

export function writeActiveThemePrefs(
  storage: KeyValueStorage | null | undefined,
  prefs: ThemePreferences
): void {
  if (!storage) return;
  try {
    storage.setItem(
      GLOBAL_THEME_KEY,
      JSON.stringify({
        mode: normalizeThemeMode(prefs.mode),
        accent: normalizeAccentColor(prefs.accent)
      })
    );
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

export function readAccountThemePrefs(
  storage: KeyValueStorage | null | undefined,
  userId?: string | null
): ThemePreferences | null {
  if (!storage || !userId) return null;
  try {
    return parsePrefsJson(storage.getItem(`${USER_THEME_KEY_PREFIX}${userId}`));
  } catch {
    return null;
  }
}

export function writeAccountThemePrefs(
  storage: KeyValueStorage | null | undefined,
  userId: string | null | undefined,
  prefs: ThemePreferences
): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(
      `${USER_THEME_KEY_PREFIX}${userId}`,
      JSON.stringify({
        mode: normalizeThemeMode(prefs.mode),
        accent: normalizeAccentColor(prefs.accent)
      })
    );
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

/**
 * Sync active preferences when authentication state changes:
 * - If the newly authenticated user has a stored account preference, restore it and sync global storage.
 * - If the newly authenticated user has never set a preference yet, keep current device prefs unchanged.
 * - On logout (userId -> null), keep active prefs so UI remains consistent across transitions.
 */
export function resolvePrefsOnAccountSwitch(
  storage: KeyValueStorage | null | undefined,
  userId: string | null | undefined,
  currentPrefs: ThemePreferences
): ThemePreferences {
  if (!userId) {
    return currentPrefs;
  }
  const savedForAccount = readAccountThemePrefs(storage, userId);
  if (savedForAccount) {
    writeActiveThemePrefs(storage, savedForAccount);
    return savedForAccount;
  }
  return currentPrefs;
}
