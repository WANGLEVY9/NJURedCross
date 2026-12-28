import { getSessionState } from '@/lib/api';

/**
 * Native derives both inside each shell (legacy-activity-workspace.js:43-44,
 * special-registry-workspace.js:13): account id first, username as fallback.
 * Shared so the detail branches do not each keep a private copy.
 */
export function currentActor(): string {
  const user = getSessionState().user as { accountId?: string; username?: string } | null;
  return user?.accountId || user?.username || '';
}

export function currentSuperAdmin(): boolean {
  return (getSessionState().user as { role?: string } | null)?.role === 'super_admin';
}