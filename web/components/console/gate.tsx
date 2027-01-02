'use client';

/**
 * Console gating — reproduces `public/app/main.js:98-126` exactly:
 *
 *   requireConsoleSession  no session → /console/login?next=<pathname+search>
 *                          session without consoleAccess → /me
 *   requireConsoleScope    missing scope → /console/overview?forbidden=<scope>
 *   requireFinanceConsole  localPreview falls back to the materials scope;
 *                          absent financePermissions refresh the session once;
 *                          finance assignments OR consoleAccess may enter.
 *
 * The server stays the authority on every read and write; these predicates only
 * decide what the console shows and where the router sends people.
 *
 * `/me` is not migrated, so that verdict leaves the Next router entirely
 * (`leaveTo`). A verdict that points at a migrated route — including
 * `/console/login`, which swaps the shell out for the `(console-auth)` group —
 * uses `router.replace`, matching the native SPA redirect.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { getSessionState, onSessionChange, refreshSession, type SessionState } from '@/lib/api';
import { hasConsoleAccess, hasPermission } from '@/lib/console-access';
import { leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { SkeletonBlock, SkeletonMetrics } from '@/components/ui/skeleton';
import { isConsoleMigrated } from './routes';

/** `session` = requireConsoleSession, `finance` = requireFinanceConsole. */
export type ConsoleGuard = 'session' | 'finance' | { scope: string };

export type ConsoleVerdict = true | string;

let sessionResolution: Promise<SessionState | null> | null = null;

/**
 * Native `ensureSession` (main.js:85-92). Concurrent guards share one refresh;
 * the handle is released once it settles so a later navigation can retry —
 * native keeps the settled promise forever, which strands a tab whose first
 * refresh failed (deliberate deviation, see CONSOLE_FOUNDATION_SPEC.md).
 */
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

function loginTarget(): string {
  return `/console/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}

/** Re-evaluate a delivered session without causing another session notification. */
function currentVerdict(guard: ConsoleGuard): ConsoleVerdict {
  const { authenticated, user } = getSessionState();
  if (!authenticated) return loginTarget();
  if (guard === 'finance' && user?.localPreview !== true) {
    // Administrators can enter the status page. The server checks each financial operation.
    return user?.financePermissions?.length || hasConsoleAccess() ? true : '/me';
  }
  if (!hasConsoleAccess()) return '/me';
  if (guard === 'session') return true;
  const scope = guard === 'finance' ? 'materials' : guard.scope;
  return hasPermission(scope) ? true : `/console/overview?forbidden=${encodeURIComponent(scope)}`;
}

async function loadGuardSession(guard: ConsoleGuard) {
  const session = await ensureSession();
  // An already-open tab may predate financial assignments or a server release.
  if (guard === 'finance' && session && session.user?.localPreview !== true && !session.user?.financePermissions?.length) {
    await refreshSession().catch(() => null);
  }
}

export async function resolveConsoleGuard(guard: ConsoleGuard): Promise<ConsoleVerdict> {
  await loadGuardSession(guard);
  return currentVerdict(guard);
}

export function resolveConsoleSession(): Promise<ConsoleVerdict> {
  return resolveConsoleGuard('session');
}

export function resolveConsoleScope(scope: string): Promise<ConsoleVerdict> {
  return resolveConsoleGuard({ scope });
}

export function resolveFinanceConsole(): Promise<ConsoleVerdict> {
  return resolveConsoleGuard('finance');
}

export type ConsoleGateStatus = 'checking' | 'allowed' | 'leaving';

function guardKey(guard: ConsoleGuard): string {
  return typeof guard === 'string' ? guard : `scope:${guard.scope}`;
}

/**
 * Runs the guard for the current route and keeps it honest across session
 * changes (logout, permission grant, CSRF refresh). Business children must not
 * render before `status === 'allowed'`.
 */
export function useConsoleGate(guard: ConsoleGuard = 'session'): ConsoleGateStatus {
  const pathname = usePathname();
  const router = useRouter();
  const [status, setStatus] = useState<ConsoleGateStatus>('checking');
  const key = guardKey(guard);

  useEffect(() => {
    let cancelled = false;
    let ready = false;
    const activeGuard: ConsoleGuard = key === 'session' || key === 'finance' ? key : { scope: key.slice('scope:'.length) };
    const applySession = () => {
      if (cancelled || !ready) return;
      const verdict = currentVerdict(activeGuard);
      if (verdict === true) {
        setStatus('allowed');
        return;
      }
      setStatus('leaving');
      if (isConsoleMigrated(verdict)) router.replace(verdict);
      else leaveTo(verdict);
    };
    // A refresh emits onSessionChange even when the credentials did not change.
    // Wait for the initial check (including the optional finance refresh), then
    // consume the latest snapshot directly on logout, role changes and CSRF renewal.
    const off = onSessionChange(applySession);
    void timeBrowserPhase(pathname, 'session', () => loadGuardSession(activeGuard)).then(() => {
      ready = true;
      applySession();
    }).catch(() => {
      if (cancelled) return;
      setStatus('leaving');
      leaveTo(loginTarget());
    });
    return () => {
      cancelled = true;
      off();
    };
  }, [pathname, router, key]);

  return status;
}

/** Route-level gate: skeleton while checking, nothing business-shaped before it. */
export function ConsoleGate({ guard = 'session', children }: { guard?: ConsoleGuard; children: ReactNode }) {
  const status = useConsoleGate(guard);
  if (status !== 'allowed') {
    return (
      <div className="wspad" role="status" aria-label="正在校验管理端权限">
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