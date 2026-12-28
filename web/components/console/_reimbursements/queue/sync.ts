'use client';

import { useEffect } from 'react';

const CHANNEL = 'nju-materials-changes';

/** Refresh hints only: no account details or application data cross tabs. */
export function announceMaterialChange(type = 'borrow-created'): void {
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage({ type });
    channel.close();
  } catch {
    /* Focus refresh remains available when channels are unsupported. */
  }
}

/** materials-sync.js — reload on tab focus, visibility return and matching broadcasts. */
export function useMaterialChanges(refresh: () => void, types: string[] = ['reimbursement-created']): void {
  useEffect(() => {
    let disposed = false;
    let refreshing = false;
    let channel: BroadcastChannel | null = null;
    const reload = () => {
      if (disposed || refreshing || document.visibilityState !== 'visible') return;
      refreshing = true;
      Promise.resolve()
        .then(refresh)
        .catch(() => {})
        .finally(() => {
          refreshing = false;
        });
    };
    window.addEventListener('focus', reload);
    document.addEventListener('visibilitychange', reload);
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = (event) => {
        if (types.includes((event.data as { type?: string } | null)?.type || '')) reload();
      };
    } catch {
      /* A browser without channels refreshes when the console is revisited. */
    }
    return () => {
      disposed = true;
      window.removeEventListener('focus', reload);
      document.removeEventListener('visibilitychange', reload);
      channel?.close();
    };
  }, [refresh, types]);
}