'use client';

/**
 * Portal session gating — reproduces `public/app/main.js:129-133`
 * (`requirePortalSession`): no session → `/login?next=<pathname+search>`.
 *
 * The verdict is a full href, so it goes through `isMigrated`: a migrated
 * sign-in screen stays on the client router, an unmigrated one leaves it
 * (`leaveTo`) for nginx to serve from the native shell. The server stays the
 * authority on every read and write; this only decides what the page shows.
 *
 * The console counterpart is `components/console/gate.tsx`; the two are kept
 * separate because they redirect to different surfaces and read different
 * predicates, exactly as native keeps `requirePortalSession` apart from
 * `requireConsoleSession`.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getSessionState, onSessionChange, type SessionState } from '@/lib/api';
import { readPortalRouteSession } from '@/components/portal/route-session';
import { isMigrated, leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { SkeletonBlock, SkeletonMetrics } from '@/components/ui/skeleton';

let sessionResolution: Promise<SessionState | null> | null = null;

/**
 * Native `ensureSession` (main.js:85-92). Concurrent guards share one refresh;
 * the handle is released once it settles so a later navigation can retry —
 * native keeps the settled promise forever, which strands a tab whose first
 * refresh failed (same deliberate deviation as the console gate).
 */
async function ensureSession(): Promise<SessionState | null> {
  if (!getSessionState().authenticated) {
    sessionResolution ||= readPortalRouteSession()
      .catch(() => null)
      .finally(() => {
        sessionResolution = null;
      });
    await sessionResolution;
  }
  const session = getSessionState();
  return session.authenticated ? session : null;
}

function loginTarget(): string {
  return `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

export type PortalVerdict = true | string;

export async function resolvePortalSession(): Promise<PortalVerdict> {
  const session = await ensureSession();
  return session ? true : loginTarget();
}

export type PortalGateStatus = 'checking' | 'allowed' | 'leaving';

/** Re-runs on session change so a logout mid-page still redirects. */
export function usePortalGate(): PortalGateStatus {
  const pathname = usePathname();
  const router = useRouter();
  const [status, setStatus] = useState<PortalGateStatus>('checking');

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const verdict = await timeBrowserPhase(pathname, 'session', resolvePortalSession);
      if (cancelled) return;
      if (verdict === true) {
        setStatus('allowed');
        return;
      }
      setStatus('leaving');
      if (isMigrated(verdict)) router.replace(verdict);
      else leaveTo(verdict);
    };
    void run().catch(() => {
      if (cancelled) return;
      setStatus('leaving');
      const target = loginTarget();
      if (isMigrated(target)) router.replace(target);
      else leaveTo(target);
    });
    const off = onSessionChange(() => {
      void run().catch(() => {});
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [pathname, router]);

  return status;
}

/** Route-level gate: skeleton while checking, nothing business-shaped before it. */
export function PortalGate({ children }: { children: ReactNode }) {
  const status = usePortalGate();
  if (status !== 'allowed') {
    return (
      <div className="view shell-container" role="status" aria-label="正在校验登录状态">
        <div className="stack-8">
          <SkeletonBlock className="min-h-16" />
          <SkeletonMetrics count={4} />
          <SkeletonBlock />
        </div>
      </div>
    );
  }
  return <>{children}</>;
}