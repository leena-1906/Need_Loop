import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth } from './AuthContext';
import {
  AccentColor,
  ResolvedTheme,
  ThemeMode,
  ThemePreferences,
  readActiveThemePrefs,
  resolvePrefsOnAccountSwitch,
  resolveThemeMode,
  writeAccountThemePrefs,
  writeActiveThemePrefs
} from '../utils/themeStorage';

interface ThemeContextType {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  accentColor: AccentColor;
  systemPrefersDark: boolean;
  setThemeMode: (mode: ThemeMode) => void;
  setAccentColor: (accent: AccentColor) => void;
  setPreferences: (prefs: Partial<ThemePreferences>) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getInitialSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState<ThemePreferences>(() =>
    readActiveThemePrefs(getSafeLocalStorage())
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getInitialSystemDark);

  // Listen to OS/device color-scheme changes for System Default mode
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }
    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  // Restore account-specific preference on login / account switch while preserving across logout
  useEffect(() => {
    const userId = user?._id || null;
    if (!userId) return;
    const storage = getSafeLocalStorage();
    setPrefs((prev) => resolvePrefsOnAccountSwitch(storage, userId, prev));
  }, [user?._id]);

  const resolvedTheme: ResolvedTheme = resolveThemeMode(prefs.mode, systemPrefersDark);

  // Apply Tailwind dark class + data-accent attribute to document root
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.setAttribute('data-accent', prefs.accent);
    root.style.colorScheme = resolvedTheme;
  }, [resolvedTheme, prefs.accent]);

  const setPreferences = useCallback(
    (partial: Partial<ThemePreferences>) => {
      const storage = getSafeLocalStorage();
      const userId = user?._id || null;
      setPrefs((prev) => {
        const next: ThemePreferences = {
          mode: partial.mode ?? prev.mode,
          accent: partial.accent ?? prev.accent
        };
        writeActiveThemePrefs(storage, next);
        if (userId) {
          writeAccountThemePrefs(storage, userId, next);
        }
        return next;
      });
    },
    [user?._id]
  );

  const setThemeMode = useCallback(
    (mode: ThemeMode) => setPreferences({ mode }),
    [setPreferences]
  );

  const setAccentColor = useCallback(
    (accent: AccentColor) => setPreferences({ accent }),
    [setPreferences]
  );

  return (
    <ThemeContext.Provider
      value={{
        themeMode: prefs.mode,
        resolvedTheme,
        accentColor: prefs.accent,
        systemPrefersDark,
        setThemeMode,
        setAccentColor,
        setPreferences
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
};
