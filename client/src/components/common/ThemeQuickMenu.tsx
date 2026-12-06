import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Sun, Moon, Monitor, Check, SlidersHorizontal } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { AccentColor, ThemeMode } from '../../utils/themeStorage';
import { isStandardUserAccount } from '../routing/RouteGuards';

const MODES: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor }
];

const ACCENTS: Array<{ id: AccentColor; label: string; hex: string }> = [
  { id: 'indigo', label: 'Indigo', hex: '#4F46E5' },
  { id: 'violet', label: 'Violet', hex: '#7C3AED' },
  { id: 'blue', label: 'Blue', hex: '#2563EB' }
];

interface ThemeQuickMenuProps {
  align?: 'left' | 'right';
  inline?: boolean;
  onActionDone?: () => void;
}

export const ThemeQuickMenu: React.FC<ThemeQuickMenuProps> = ({
  align = 'right',
  inline = false,
  onActionDone
}) => {
  const { themeMode, resolvedTheme, accentColor, setThemeMode, setAccentColor } = useTheme();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || inline) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, inline]);

  const ActiveIcon =
    themeMode === 'system' ? Monitor : resolvedTheme === 'dark' ? Moon : Sun;

  const canOpenSettingsPage = user && isStandardUserAccount(user.role);

  const controlsBody = (
    <div className="space-y-3">
      <div>
        <p className="text-[10px] font-mono uppercase tracking-wider text-th-text-muted mb-1.5">
          Theme Mode
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {MODES.map(({ id, label, icon: Icon }) => {
            const active = themeMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setThemeMode(id);
                  onActionDone?.();
                }}
                aria-pressed={active}
                className={`flex flex-col items-center justify-center gap-1 py-2 px-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-th-accent text-white border-th-accent shadow-sm'
                    : 'bg-th-elevated/70 hover:bg-th-elevated text-th-text-secondary border-th-border'
                }`}
              >
                <Icon size={14} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-[10px] font-mono uppercase tracking-wider text-th-text-muted mb-1.5">
          Accent Color
        </p>
        <div className="grid grid-cols-3 gap-1.5">
          {ACCENTS.map((item) => {
            const active = accentColor === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setAccentColor(item.id);
                  onActionDone?.();
                }}
                aria-pressed={active}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-th-accent-soft border-th-accent text-th-accent-text'
                    : 'bg-th-elevated/70 hover:bg-th-elevated border-th-border text-th-text-secondary'
                }`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-white shrink-0"
                  style={{ backgroundColor: item.hex }}
                  aria-hidden="true"
                >
                  {active && <Check size={9} strokeWidth={3} />}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  if (inline) {
    return (
      <div className="p-3.5 rounded-2xl bg-th-elevated/60 border border-th-border space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-heading font-bold text-th-text flex items-center gap-1.5">
            <ActiveIcon size={14} className="text-th-accent-text" />
            <span>Appearance</span>
          </span>
          <span className="text-[10px] font-mono text-th-text-muted capitalize">
            {resolvedTheme} · {accentColor}
          </span>
        </div>
        {controlsBody}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Appearance and theme settings"
        title="Appearance & Accent Theme"
        className="flex items-center gap-1.5 p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-th-elevated border border-th-border hover:border-th-accent text-th-text-secondary hover:text-th-text transition-all cursor-pointer"
      >
        <ActiveIcon size={15} className="text-th-accent-text" />
        <span
          className="w-2 h-2 rounded-full bg-th-accent shrink-0 hidden sm:inline-block"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Theme switcher"
          className={`absolute top-11 ${
            align === 'left' ? 'left-0' : 'right-0'
          } w-64 bg-th-surface border border-th-border rounded-2xl shadow-xl p-3.5 z-50 space-y-3 animate-fadeIn text-th-text`}
        >
          <div className="flex items-center justify-between pb-2 border-b border-th-border">
            <span className="text-xs font-heading font-bold text-th-text">Appearance</span>
            <span className="text-[10px] font-mono text-th-accent-text capitalize">
              {themeMode === 'system' ? `System (${resolvedTheme})` : themeMode}
            </span>
          </div>

          {controlsBody}

          {canOpenSettingsPage && (
            <Link
              to="/settings"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 pt-2 border-t border-th-border text-[11px] font-semibold text-th-accent-text hover:underline"
            >
              <SlidersHorizontal size={12} />
              <span>Open Full Appearance Settings</span>
            </Link>
          )}
        </div>
      )}
    </div>
  );
};
