'use client';

/**
 * ConsoleLink — the console's strangler boundary, mirroring
 * `components/shell/shell-link.tsx` for the operations surface.
 *
 * A console route that exists in this Next app gets Next's client router (and
 * its module prefetch). Everything else — `/me`, `/`, and any console module
 * still served by the native shell — stays a plain anchor so the browser
 * performs a full document load. Crossing surfaces inside one document is
 * forbidden: the two shells carry two style bundles (native main.js:44-52).
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useConsoleLeaveAction } from './chrome';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { getSessionState, request } from '@/lib/api';
import { CONSOLE_NAV_PREFETCH, isConsoleMigrated } from './routes';

export interface ConsoleLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string;
  children?: ReactNode;
}

export function ConsoleLink({ href, children, ...rest }: ConsoleLinkProps) {
  const router = useRouter();
  const runAfterLeave = useConsoleLeaveAction();
  if (isConsoleMigrated(href)) {
    return (
      <Link
        href={href}
        {...rest}
        onNavigate={(event) => {
          // Next only calls this for same-tab client navigations. Modified
          // clicks and full document loads keep their native behavior.
          if (!runAfterLeave) return;
          event.preventDefault();
          runAfterLeave(() => router.push(href));
        }}
      >
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}

const warmed = new Set<string>();

/**
 * Hover/focus warming (native `prefetchRead`, core/api.js:231-234): only with a
 * live session, once per destination, failures swallowed — the page still loads
 * through its own region. Unmigrated destinations are skipped: the native shell
 * warms them after the full document load.
 */
export function warmConsoleRoute(path: string): void {
  if (warmed.has(path)) return;
  warmed.add(path);
  if (!getSessionState().authenticated) return;
  if (!isConsoleMigrated(path)) return;
  for (const target of CONSOLE_NAV_PREFETCH[path] ?? []) void request(target).catch(() => {});
}

/** Test seam: forget which destinations were already warmed. */
export function resetConsoleWarm(): void {
  warmed.clear();
}