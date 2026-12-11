'use client';

/**
 * The strangler boundary. Every route this page links to (/me, /morning,
 * /games/*, /login) is still served by the native shell, so `isMigrated` decides
 * between the client router and a full document load — never a hard-coded push.
 */
import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { isMigrated, leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';

export function useCommunityNavigate(route: string) {
  const router = useRouter();
  return useCallback(
    (href: string) => {
      void timeBrowserPhase(route, 'navigation', () => {
        if (isMigrated(href)) router.push(href);
        else leaveTo(href);
      });
    },
    [route, router],
  );
}