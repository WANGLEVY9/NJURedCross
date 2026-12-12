'use client';

import { usePathname } from 'next/navigation';
import { isMigrated } from '@/lib/navigation';
import { isConsoleMigrated } from '@/components/console/routes';

function isConsolePath(path: string): boolean {
  return /^\/(?:console|admin)(?:\/|$)/.test(path);
}

/**
 * Whether a link may use Next's client router.
 *
 * The two surfaces carry two shells and two style bundles, so a cross-surface
 * hop is always a full document load (console/routes.ts:53-58). Within one
 * surface only that surface's registry decides: the portal registry does not
 * list console routes, so consulting it alone would reload the document for
 * every console-to-console link.
 */
export function useClientRoutable(href: string): boolean {
  const pathname = usePathname() ?? '';
  const path = href.split('?')[0].split('#')[0];
  if (!path.startsWith('/')) return false;
  const toConsole = isConsolePath(path);
  if (toConsole !== isConsolePath(pathname)) return false;
  return toConsole ? isConsoleMigrated(href) : isMigrated(href);
}