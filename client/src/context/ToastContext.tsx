import React, { createContext, useContext, useState, useCallback, useRef, useMemo } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: string;
  variant: ToastVariant;
  message: string;
  title?: string;
}

interface ToastContextType {
  showToast: (variant: ToastVariant, message: string, options?: { title?: string; durationMs?: number }) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

const DEDUPE_WINDOW_MS = 2500;
const MAX_TOASTS = 4;

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const recentKeysRef = useRef<Map<string, number>>(new Map());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      clearTimeout(t);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (variant: ToastVariant, rawMessage: string, options?: { title?: string; durationMs?: number }) => {
      const message = String(rawMessage || '').trim();
      if (!message) return;

      const dedupeKey = `${variant}:${message}`;
      const now = Date.now();
      const lastSeen = recentKeysRef.current.get(dedupeKey) || 0;
      if (now - lastSeen < DEDUPE_WINDOW_MS) {
        return;
      }
      recentKeysRef.current.set(dedupeKey, now);

      const id = `toast_${now}_${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = options?.durationMs ?? (variant === 'error' ? 5000 : 3800);

      setToasts((prev) => {
        const next = [...prev, { id, variant, message, title: options?.title }];
        return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
      });

      const timer = setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const value = useMemo<ToastContextType>(
    () => ({
      showToast,
      success: (msg, title) => showToast('success', msg, { title }),
      error: (msg, title) => showToast('error', msg, { title }),
      warning: (msg, title) => showToast('warning', msg, { title }),
      info: (msg, title) => showToast('info', msg, { title }),
      dismissToast
    }),
    [showToast, dismissToast]
  );

  const getStyle = (variant: ToastVariant) => {
    switch (variant) {
      case 'success':
        return {
          container:
            'bg-th-surface/95 border-emerald-300 dark:border-emerald-500/50 text-th-text shadow-xl',
          icon: <CheckCircle2 size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        };
      case 'error':
        return {
          container:
            'bg-th-surface/95 border-rose-300 dark:border-rose-500/50 text-th-text shadow-xl',
          icon: <AlertCircle size={16} className="text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
        };
      case 'warning':
        return {
          container:
            'bg-th-surface/95 border-amber-300 dark:border-amber-500/50 text-th-text shadow-xl',
          icon: <AlertTriangle size={16} className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
        };
      case 'info':
      default:
        return {
          container:
            'bg-th-surface/95 border-th-accent-border text-th-text shadow-xl',
          icon: <Info size={16} className="text-th-accent-text shrink-0 mt-0.5" />
        };
    }
  };

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Accessible Global Toast Stack */}
      <div
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        className="fixed z-[70] bottom-20 lg:bottom-6 right-3 sm:right-6 left-3 sm:left-auto sm:w-96 flex flex-col gap-2 pointer-events-none"
      >
        {toasts.map((item) => {
          const style = getStyle(item.variant);
          return (
            <div
              key={item.id}
              role={item.variant === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-2xl border backdrop-blur-xl animate-fadeIn ${style.container}`}
            >
              {style.icon}
              <div className="flex-1 min-w-0 text-xs">
                {item.title && (
                  <p className="font-heading font-bold text-th-text mb-0.5">{item.title}</p>
                )}
                <p className="text-th-text-secondary leading-relaxed break-words">{item.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(item.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg text-th-text-muted hover:text-th-text hover:bg-th-elevated transition-colors cursor-pointer shrink-0"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};
