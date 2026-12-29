'use client';

/**
 * Soft session gate — port of public/app/portal/auth-gate.js, shared by the
 * morning family and 任务申领.
 *
 * No route guards: an anonymous visitor gets a 200, the page head and this panel
 * (spec §2/§6). The panel replaces the submit affordance instead of letting
 * someone fill in a long form and lose it at the end. `./gate.tsx` is the other
 * half: a hard gate that leaves for `/login` instead of rendering a panel.
 *
 * Follow the same migration boundary as the hard gate. Reloading the entire
 * document during a 401 can interrupt prefetches for the newly visible links.
 */
import { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { getSessionState, onSessionChange, type SessionState } from '@/lib/api';
import { readPortalRouteSession } from '@/components/portal/route-session';
import { isMigrated, leaveTo } from '@/lib/navigation';
import { timeBrowserPhase } from '@/lib/telemetry';
import { ButtonLink } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { shellIcon } from '@/components/shell/icons';

const LockIcon = shellIcon('lock');

export interface PortalSession {
  session: SessionState;
  authenticated: boolean;
  /** False until the session request settled, so no business data renders early. */
  ready: boolean;
}

/**
 * ensureSession (native main.js:238-241 runs it before every morning page).
 * The shell refreshes the session for the header; the page still owns its own
 * gate because a failed shell refresh must not leave the region loading forever.
 * `onSessionChange` keeps it live: signing in elsewhere hydrates this page in
 * place, with no reload and no polling.
 */
export function usePortalSession(): PortalSession {
  const [session, setSession] = useState<SessionState>(() => getSessionState());
  const [ready, setReady] = useState<boolean>(() => getSessionState().authenticated);
  const route = usePathname();

  useEffect(() => onSessionChange((next) => {
    setSession(next);
    setReady(true);
  }), []);

  useEffect(() => {
    let alive = true;
    void timeBrowserPhase(route, 'session', () => readPortalRouteSession())
      .catch(() => null)
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [route]);

  return { session, authenticated: session.authenticated, ready };
}

/** `next` carries the query string too, so a deep link survives the round trip. */
export function useLoginHref(): string {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  return `/login?next=${encodeURIComponent(`${pathname}${query ? `?${query}` : ''}`)}`;
}

/** redirectIfAuthError: only a 401 leaves for the sign-in screen. */
export function useAuthRedirect(): (error: { isAuth?: boolean } | null | undefined) => boolean {
  const loginHref = useLoginHref();
  const router = useRouter();
  return (error) => {
    if (!error?.isAuth) return false;
    if (isMigrated(loginHref)) router.replace(loginHref);
    else leaveTo(loginHref);
    return true;
  };
}

export function PortalLoginPanel({ what = '提交', hint = '' }: { what?: string; hint?: string }) {
  const loginHref = useLoginHref();
  return (
    <Panel>
      <div className="stack-4">
        <Notice tone="warning" title="这一步需要账号身份">
          {`${what}需要先登录活动平台。登录后提交的内容会归属到你的账号，之后可以在会员中心里随时查看审核与处理进度。`}
        </Notice>
        {hint ? <p className="t-caption t-muted">{hint}</p> : null}
        <div className="row-3 row-wrap items-center">
          <ButtonLink href={loginHref} variant="primary" icon={LockIcon}>
            登录活动平台
          </ButtonLink>
          <span className="t-caption t-muted">还没有账号？账号由平台管理员发放。</span>
        </div>
      </div>
    </Panel>
  );
}
