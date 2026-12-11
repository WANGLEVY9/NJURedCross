'use client';

/**
 * CONSOLE_ACTIVITY_SPEC §5.3 — the idempotent-recheck semantics shared by the four
 * irreversible writes (restore, recycle, copy draft, cancel/end/delete).
 *
 * `requestId` is minted once and reused on retry, so a re-send reconciles the
 * original request instead of performing a second irreversible write. Pending
 * lives in component state rather than a module singleton: `refreshToken` remounts
 * the whole outlet, and a module-level payload would let one activity's confirm
 * dialog read another's pending.
 */
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { useFlash } from '@/components/console/flash';

export interface UncertainActionOptions {
  confirmLabel: string;
  uncertainTitle?: string;
  uncertainMessage?: string;
  successTitle?: string;
}

export interface UncertainAction<T> {
  pending: T | null;
  busy: boolean;
  uncertain: boolean;
  confirmLabel: string;
  /** true only when the server confirmed success; false means keep the overlay open. */
  run: (makePayload: () => T, send: (payload: T) => Promise<unknown>) => Promise<boolean>;
  reset: () => void;
}

export function useUncertainAction<T>({
  confirmLabel,
  uncertainTitle = '操作结果待核对',
  uncertainMessage = '请点击核对操作结果。',
  successTitle,
}: UncertainActionOptions): UncertainAction<T> {
  const { notify } = useFlash();
  const [pending, setPending] = useState<T | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  // run() must read the payload it just minted in the same tick, before state commits.
  const pendingRef = useRef<T | null>(null);

  const reset = useCallback(() => {
    pendingRef.current = null;
    setPending(null);
    setUncertain(false);
  }, []);

  const run = useCallback(
    async (makePayload: () => T, send: (payload: T) => Promise<unknown>) => {
      const payload = pendingRef.current ?? makePayload();
      pendingRef.current = payload;
      setPending(payload);
      setBusy(true);
      try {
        await send(payload);
        pendingRef.current = null;
        setPending(null);
        setUncertain(false);
        if (successTitle) notify({ tone: 'success', title: successTitle });
        return true;
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 0;
        // No status or 5xx: the write may have landed. Keep the payload for recheck.
        if (!status || status >= 500) {
          setUncertain(true);
          notify({ tone: 'warning', title: uncertainTitle, message: uncertainMessage });
          return false;
        }
        pendingRef.current = null;
        setPending(null);
        setUncertain(false);
        notify({ tone: 'error', title: error instanceof Error ? error.message : '操作失败' });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [notify, successTitle, uncertainTitle, uncertainMessage],
  );

  return {
    pending,
    busy,
    uncertain,
    confirmLabel: uncertain ? '核对操作结果' : confirmLabel,
    run,
    reset,
  };
}