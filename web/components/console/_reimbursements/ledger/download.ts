'use client';

/**
 * Binary download — the React equivalent of reimbursement-ledger.js:47-49 and
 * :64-65. The blob itself always comes from `requestBlob` (../api.ts), so CSRF,
 * 401 handling and the `binary` telemetry phase stay single-source; this hook
 * only owns the object URL lifecycle.
 *
 * Every URL is revoked after the click settles, and all outstanding URLs are
 * revoked on unmount so a disposed page cannot leak them (native `disposed`).
 */
import { useCallback, useEffect, useRef } from 'react';

const REVOKE_DELAY = 1000;

export type BlobDownload = (blob: Blob, filename: string) => boolean;

export function useBlobDownload(): BlobDownload {
  const alive = useRef(true);
  const urls = useRef(new Set<string>());

  useEffect(() => {
    alive.current = true;
    const pending = urls.current;
    return () => {
      alive.current = false;
      for (const url of pending) URL.revokeObjectURL(url);
      pending.clear();
    };
  }, []);

  return useCallback((blob: Blob, filename: string): boolean => {
    if (!alive.current) return false;
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }, REVOKE_DELAY);
    return true;
  }, []);
}