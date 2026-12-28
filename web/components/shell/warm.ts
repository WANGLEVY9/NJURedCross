import { getSessionState, request } from '@/lib/api';
import { PORTAL_PREFETCH, isMigrated } from '@/lib/navigation';

const warmed = new Set<string>();

/**
 * Click-ahead warming. Unmigrated routes are deliberately skipped: their modules
 * and first-screen reads are warmed by the native shell after the full document
 * load, and prefetching them here would only add a cross-shell round trip.
 */
export function warmRoute(path: string): void {
  if (!isMigrated(path) || warmed.has(path)) return;
  warmed.add(path);
  if (!getSessionState().authenticated) return;
  for (const target of PORTAL_PREFETCH[path] ?? []) void request(target).catch(() => {});
}