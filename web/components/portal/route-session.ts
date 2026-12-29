'use client';

import { refreshSession, type SessionState } from '@/lib/api';

let initialRead: Promise<SessionState> | null = null;

/**
 * The portal shell and its page gate mount together. Let those effects
 * observe one verdict. Drop the handle before the network can respond.
 * Later navigation, sign-in, sign-out and explicit refreshes stay independent.
 */
export function readPortalRouteSession(): Promise<SessionState> {
  if (typeof window === 'undefined') return refreshSession();
  if (!initialRead) {
    initialRead = refreshSession();
    queueMicrotask(() => { initialRead = null; });
  }
  return initialRead;
}
