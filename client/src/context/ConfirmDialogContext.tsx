import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
}

interface PromptOptions {
  title: string;
  message: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
}

type ActiveModal =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void }
  | null;

interface ConfirmDialogContextType {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  promptReason: (options: PromptOptions) => Promise<string | null>;
}

const ConfirmDialogContext = createContext<ConfirmDialogContextType | undefined>(undefined);

export const ConfirmDialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [modal, setModal] = useState<ActiveModal>(null);
  const [inputValue, setInputValue] = useState('');
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const primaryButtonRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const restoreFocus = () => {
    const el = lastFocusedRef.current;
    lastFocusedRef.current = null;
    if (el && typeof el.focus === 'function') {
      setTimeout(() => el.focus(), 0);
    }
  };

  const confirm = useCallback((options: ConfirmOptions) => {
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    return new Promise<boolean>((resolve) => {
      setModal({ kind: 'confirm', options, resolve });
    });
  }, []);

  const promptReason = useCallback((options: PromptOptions) => {
    lastFocusedRef.current = document.activeElement as HTMLElement | null;
    setInputValue(options.defaultValue || '');
    return new Promise<string | null>((resolve) => {
      setModal({ kind: 'prompt', options, resolve });
    });
  }, []);

  const handleCloseCancel = useCallback(() => {
    setModal((prev) => {
      if (!prev) return null;
      if (prev.kind === 'confirm') prev.resolve(false);
      else prev.resolve(null);
      restoreFocus();
      return null;
    });
  }, []);

  const handleConfirmAction = useCallback(() => {
    setModal((prev) => {
      if (!prev) return null;
      if (prev.kind === 'confirm') prev.resolve(true);
      else prev.resolve(inputValue);
      restoreFocus();
      return null;
    });
  }, [inputValue]);

  useEffect(() => {
    if (!modal) return;
    if (modal.kind === 'prompt') {
      inputRef.current?.focus();
    } else {
      primaryButtonRef.current?.focus();
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCloseCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, handleCloseCancel]);

  return (
    <ConfirmDialogContext.Provider value={{ confirm, promptReason }}>
      {children}

      {modal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="needloop-dialog-title"
          aria-describedby="needloop-dialog-desc"
          className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseCancel();
          }}
        >
          <div className="bg-th-surface border border-th-border rounded-3xl p-6 max-w-md w-full space-y-4 animate-scaleUp shadow-2xl text-th-text">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                    modal.kind === 'confirm' && modal.options.variant === 'danger'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
                      : 'bg-th-accent-soft border-th-accent-border text-th-accent-text'
                  }`}
                >
                  {modal.kind === 'confirm' && modal.options.variant === 'danger' ? (
                    <AlertTriangle size={18} />
                  ) : (
                    <HelpCircle size={18} />
                  )}
                </div>
                <h2 id="needloop-dialog-title" className="font-heading font-extrabold text-base sm:text-lg text-th-text">
                  {modal.options.title}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleCloseCancel}
                aria-label="Close dialog"
                className="p-1.5 rounded-xl text-th-text-muted hover:text-th-text hover:bg-th-elevated transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <p id="needloop-dialog-desc" className="text-xs text-th-text-secondary leading-relaxed">
              {modal.options.message}
            </p>

            {modal.kind === 'prompt' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleConfirmAction();
                }}
                className="space-y-3"
              >
                {modal.options.label && (
                  <label htmlFor="needloop-dialog-input" className="block text-xs font-semibold text-th-text-secondary">
                    {modal.options.label}
                  </label>
                )}
                <input
                  id="needloop-dialog-input"
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={modal.options.placeholder || 'Optional note...'}
                  className="w-full px-3.5 py-2.5 bg-th-elevated border border-th-border rounded-xl text-xs text-th-text placeholder-th-text-muted focus:outline-none focus:border-th-accent"
                />

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleCloseCancel}
                    className="px-4 py-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-xs font-semibold text-th-text-secondary hover:text-th-text transition-all cursor-pointer"
                  >
                    {modal.options.cancelLabel || 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-heading font-bold text-xs transition-all cursor-pointer"
                  >
                    {modal.options.confirmLabel || 'Confirm'}
                  </button>
                </div>
              </form>
            )}

            {modal.kind === 'confirm' && (
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleCloseCancel}
                  className="px-4 py-2.5 rounded-xl bg-th-elevated hover:bg-th-subtle border border-th-border text-xs font-semibold text-th-text-secondary hover:text-th-text transition-all cursor-pointer"
                >
                  {modal.options.cancelLabel || 'Cancel'}
                </button>
                <button
                  ref={primaryButtonRef}
                  type="button"
                  onClick={handleConfirmAction}
                  className={`px-4 py-2.5 rounded-xl font-heading font-bold text-xs text-white transition-all cursor-pointer ${
                    modal.options.variant === 'danger'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-th-accent hover:bg-th-accent-hover'
                  }`}
                >
                  {modal.options.confirmLabel || 'Confirm'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </ConfirmDialogContext.Provider>
  );
};

export const useConfirm = () => {
  const context = useContext(ConfirmDialogContext);
  if (!context) {
    throw new Error('useConfirm must be used within a ConfirmDialogProvider');
  }
  return context;
};
