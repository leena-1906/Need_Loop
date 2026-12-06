import React from 'react';
import { Sun, Moon, Monitor, Palette, Check } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { AccentColor, ThemeMode } from '../../utils/themeStorage';

const MODE_OPTIONS: Array<{
  id: ThemeMode;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  {
    id: 'light',
    label: 'Light Mode',
    description: 'Bright, crisp marketplace canvas for daytime readability',
    icon: Sun
  },
  {
    id: 'dark',
    label: 'Dark Mode',
    description: 'Deep midnight navy contrast designed for low-light comfort',
    icon: Moon
  },
  {
    id: 'system',
    label: 'System Default',
    description: 'Follows your device appearance setting automatically',
    icon: Monitor
  }
];

const ACCENT_OPTIONS: Array<{
  id: AccentColor;
  label: string;
  swatchHex: string;
  description: string;
}> = [
  {
    id: 'indigo',
    label: 'Indigo',
    swatchHex: '#4F46E5',
    description: 'Classic balanced marketplace accent'
  },
  {
    id: 'violet',
    label: 'Violet',
    swatchHex: '#7C3AED',
    description: 'Vibrant NeedLoop signature accent'
  },
  {
    id: 'blue',
    label: 'Blue',
    swatchHex: '#2563EB',
    description: 'Clean high-clarity oceanic accent'
  }
];

interface AppearanceSettingsPanelProps {
  compact?: boolean;
  onPreferenceChange?: () => void;
}

export const AppearanceSettingsPanel: React.FC<AppearanceSettingsPanelProps> = ({
  compact = false,
  onPreferenceChange
}) => {
  const {
    themeMode,
    resolvedTheme,
    accentColor,
    systemPrefersDark,
    setThemeMode,
    setAccentColor
  } = useTheme();

  const handleModeSelect = (mode: ThemeMode) => {
    setThemeMode(mode);
    onPreferenceChange?.();
  };

  const handleAccentSelect = (accent: AccentColor) => {
    setAccentColor(accent);
    onPreferenceChange?.();
  };

  return (
    <section
      aria-labelledby="appearance-heading"
      className={`bg-th-surface border border-th-border rounded-3xl shadow-card ${
        compact ? 'p-5 space-y-5' : 'p-6 sm:p-8 space-y-6'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2
            id="appearance-heading"
            className="font-heading font-bold text-lg text-th-text flex items-center gap-2"
          >
            <Palette size={18} className="text-th-accent-text" />
            <span>Appearance & Theme</span>
          </h2>
          <p className="text-xs text-th-text-muted mt-0.5">
            Choose your preferred brightness and accent color. Saved across refreshes and logins.
          </p>
        </div>

        <span className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-th-accent-soft border border-th-accent-border text-[11px] font-semibold text-th-accent-text">
          Active: {resolvedTheme === 'dark' ? 'Dark' : 'Light'}
          {themeMode === 'system' ? ' (System)' : ''}
        </span>
      </div>

      {/* Theme Mode Cards */}
      <div className="space-y-2.5">
        <label className="block text-xs font-semibold text-th-text-secondary">
          Theme Mode
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {MODE_OPTIONS.map(({ id, label, description, icon: Icon }) => {
            const selected = themeMode === id;
            const liveSuffix =
              id === 'system'
                ? ` · Now ${systemPrefersDark ? 'Dark' : 'Light'}`
                : '';
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleModeSelect(id)}
                aria-pressed={selected}
                className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                  selected
                    ? 'bg-th-accent-soft border-th-accent ring-2 ring-th-accent/20 shadow-sm'
                    : 'bg-th-elevated/60 hover:bg-th-elevated border-th-border hover:border-th-border-strong'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                      selected
                        ? 'bg-th-accent text-white border-th-accent'
                        : 'bg-th-surface text-th-text-secondary border-th-border'
                    }`}
                  >
                    <Icon size={17} />
                  </div>
                  {selected && (
                    <span className="w-5 h-5 rounded-full bg-th-accent text-white flex items-center justify-center">
                      <Check size={12} strokeWidth={3} />
                    </span>
                  )}
                </div>

                <div>
                  <p className="font-heading font-bold text-sm text-th-text">
                    {label}
                    <span className="text-[11px] font-normal text-th-accent-text">
                      {liveSuffix}
                    </span>
                  </p>
                  <p className="text-[11px] text-th-text-muted mt-0.5 leading-relaxed">
                    {description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Accent Color Swatches */}
      <div className="pt-4 border-t border-th-border space-y-2.5">
        <label className="block text-xs font-semibold text-th-text-secondary">
          Accent Color
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {ACCENT_OPTIONS.map((opt) => {
            const selected = accentColor === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleAccentSelect(opt.id)}
                aria-pressed={selected}
                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-left ${
                  selected
                    ? 'bg-th-accent-soft border-th-accent ring-2 ring-th-accent/20'
                    : 'bg-th-elevated/60 hover:bg-th-elevated border-th-border hover:border-th-border-strong'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-7 h-7 rounded-xl shrink-0 border border-black/10 dark:border-white/15 shadow-sm flex items-center justify-center text-white"
                    style={{ backgroundColor: opt.swatchHex }}
                    aria-hidden="true"
                  >
                    {selected && <Check size={14} strokeWidth={3} />}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-heading font-bold text-th-text truncate">
                      {opt.label}
                    </p>
                    <p className="text-[11px] text-th-text-muted truncate">{opt.description}</p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
