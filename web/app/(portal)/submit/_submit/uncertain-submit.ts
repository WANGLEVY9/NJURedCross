'use client';

/**
 * The uncertain-write guard for 投稿, mirroring
 * `components/console/_activity/uncertain-action.ts` §5.3.
 *
 * That hook cannot be imported here: it reports through `useFlash`, which throws
 * outside ConsoleShell. The criterion is copied verbatim — `!status || status >=
 * 500` means the write may already have landed, so the page must not claim either
 * 「已提交」or「未提交」. The payload is minted once and reused on retry, so a
 * re-send reconciles the original submission instead of creating a second one.
 *
 * Everything with a definite 4xx status is rethrown for the caller to word as
 * native does (400 / 403 / 409 / 429 → 「投稿未提交」).
 */
import { useCallback, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import type { SubmissionResult } from './submit-data';
import type { SubmitFeedback } from './feedback';

export type SubmissionPayload = Record<string, unknown>;

export interface UncertainSubmit {
  uncertain: boolean;
  run: (
    makePayload: () => SubmissionPayload,
    send: (payload: SubmissionPayload) => Promise<SubmissionResult>,
  ) => Promise<SubmissionResult | null>;
  reset: () => void;
}

export function useUncertainSubmit({
  push,
  uncertainTitle,
  uncertainMessage,
}: {
  push: (feedback: SubmitFeedback) => void;
  uncertainTitle: string;
  uncertainMessage: string;
}): UncertainSubmit {
  const [uncertain, setUncertain] = useState(false);
  const payloadRef = useRef<SubmissionPayload | null>(null);

  const reset = useCallback(() => {
    payloadRef.current = null;
    setUncertain(false);
  }, []);

  const run = useCallback(
    async (makePayload: () => SubmissionPayload, send: (payload: SubmissionPayload) => Promise<SubmissionResult>) => {
      const payload = payloadRef.current ?? makePayload();
      payloadRef.current = payload;
      try {
        const result = await send(payload);
        payloadRef.current = null;
        setUncertain(false);
        return result;
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 0;
        if (!status || status >= 500) {
          setUncertain(true);
          push({ tone: 'warning', title: uncertainTitle, message: uncertainMessage });
          return null;
        }
        payloadRef.current = null;
        setUncertain(false);
        throw error;
      }
    },
    [push, uncertainMessage, uncertainTitle],
  );

  return { uncertain, run, reset };
}