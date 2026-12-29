import { request } from '@/lib/api';
import { PORTAL_PREFETCH, isMigrated } from '@/lib/navigation';

/**
 * Click-ahead warming. Unmigrated routes are deliberately skipped: their modules
 * and first-screen reads are warmed by the native shell after the full document
 * load, and prefetching them here would only add a cross-shell round trip.
 */
export function warmRoute(path: string): void {
  if (!isMigrated(path) || typeof navigator === 'undefined') return;
  const network = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (network?.saveData || network?.effectiveType?.endsWith('2g')) return;
  // Only the public projections on the route list may be warmed. The request
  // layer owns the short TTL and deduplication, so failed warmups can retry.
  for (const target of PORTAL_PREFETCH[path] ?? []) void request(target).catch(() => {});
}
