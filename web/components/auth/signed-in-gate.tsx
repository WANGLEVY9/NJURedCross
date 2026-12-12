'use client';

/**
 * `redirectIfSignedIn` (public/app/main.js:136-140) — the one guard both sign-in
 * screens share: anonymous → allow, signed in → consoleAccess ? '/console/overview' : '/me'.
 *
 * Deliberate deviation from the other web gates: this one does NOT re-run on
 * `onSessionChange`. Native evaluates a guard once per route resolution, and the
 * sign-in screens adopt a session *while mounted*; re-evaluating here would
 * bounce a fresh login to `/me` and throw away the `?next=` deep link the page
 * is about to honour.
 *
 * Cross-surface hops are always a full document load (native main.js:44-52:
 * the two shells carry two style bundles), so `/console/overview` from the
 * portal and `/me` from the console both leave the Next router.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getSessionState, refreshSession, type SessionState } from '@/lib/api';
import { hasConsoleAccess } from '@/lib/console-access';
import { isMigrated, leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { SkeletonBlock } from '@/components/ui/skeleton';
import { isConsoleMigrated } from '@/components/console/routes';

export type AuthSurface = 'portal' | 'console';

let sessionResolution: Promise<SessionState | null> | null = null;

/** Native `ensureSession` (main.js:85-92); concurrent guards share one refresh. */
async function ensureSession(): Promise<SessionState | null> {
  if (!getSessionState().authenticated) {
    sessionResolution ||= refreshSession()
      .catch(() => null)
      .finally(() => {
        sessionResolution = null;
      });
    await sessionResolution;
  }
  const session = getSessionState();
  return session.authenticated ? session : null;
}

function isConsolePath(href: string): boolean {
  return /^\/(console|admin)(?:\/|\?|#|$)/.test(href);
}

export interface AuthNavigateOptions {
  replace?: boolean;
}

export function useAuthNavigate(surface: AuthSurface): (href: string, options?: AuthNavigateOptions) => void {
  const router = useRouter();
  const pathname = usePathname();
  return useCallback(
    (href: string, { replace = false }: AuthNavigateOptions = {}) => {
      void timeBrowserPhase(pathname, 'navigation', () => {
        const sameSurface = surface === 'console' ? isConsolePath(href) : !isConsolePath(href);
        const migrated = surface === 'console' ? isConsoleMigrated(href) : isMigrated(href);
        if (sameSurface && migrated) {
          if (replace) router.replace(href);
          else router.push(href);
        } else {
          leaveTo(href);
        }
      });
    },
    [pathname, router, surface],
  );
}

export type SignedInGateStatus = 'checking' | 'allowed' | 'leaving';

export function useSignedInGate(surface: AuthSurface): SignedInGateStatus {
  const pathname = usePathname();
  const go = useAuthNavigate(surface);
  const [status, setStatus] = useState<SignedInGateStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    void timeBrowserPhase(pathname, 'session', async () => {
      const session = await ensureSession();
      if (cancelled) return;
      if (!session) {
        setStatus('allowed');
        return;
      }
      setStatus('leaving');
      go(hasConsoleAccess() ? '/console/overview' : '/me', { replace: true });
    }).catch(() => {
      // A failed refresh is not evidence of a session; native lets the visitor in.
      if (!cancelled) setStatus('allowed');
    });
    return () => {
      cancelled = true;
    };
  }, [pathname, go]);

  return status;
}

export function SignedInGate({ surface, children }: { surface: AuthSurface; children: ReactNode }) {
  const status = useSignedInGate(surface);
  if (status !== 'allowed') {
    return (
      <div
        className={surface === 'console' ? 'auth-gate-checking' : 'auth-gate-checking shell-container'}
        role="status"
        aria-label="正在校验登录状态"
      >
        <div className="stack-8">
          <SkeletonBlock className="min-h-16" />
          <SkeletonBlock />
        </div>
      </div>
    );
  }
  return <>{children}</>;
}