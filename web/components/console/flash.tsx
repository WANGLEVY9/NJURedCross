'use client';

/**
 * Transient feedback surface — the console equivalent of native `notify.*`.
 * Mirrors the frozen portal pattern (`portal-shell.tsx:30,66-69,155-159`):
 * local state + `Notice` inside a polite live region, auto-dismissed.
 * Native toasts stack; the console keeps one message at a time, which is what
 * the shell actually emits (logout, avatar, refresh, connection retry).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Notice, type NoticeTone } from '@/components/ui/notice';

export interface ConsoleFlash {
  tone: NoticeTone;
  title: string;
  message?: string;
}

interface FlashApi {
  notify: (flash: ConsoleFlash) => void;
}

const FlashContext = createContext<FlashApi | null>(null);

export function useFlash(): FlashApi {
  const value = useContext(FlashContext);
  if (!value) throw new Error('useFlash 必须在 ConsoleShell 内使用。');
  return value;
}

export function FlashProvider({ children }: { children: ReactNode }) {
  const [flash, setFlash] = useState<ConsoleFlash | null>(null);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), flash.tone === 'warning' || flash.tone === 'error' ? 7000 : 5000);
    return () => clearTimeout(timer);
  }, [flash]);

  const notify = useCallback((next: ConsoleFlash) => setFlash(next), []);
  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <FlashContext.Provider value={value}>
      {children}
      <div className="console-flash" role="status" aria-live="polite">
        {flash ? (
          <Notice tone={flash.tone} title={flash.title}>
            {flash.message ?? ''}
          </Notice>
        ) : null}
      </div>
    </FlashContext.Provider>
  );
}