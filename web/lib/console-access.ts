import { getSessionState } from './api';

/**
 * Mirrors public/app/core/api.js:82-94 against this surface's own session store.
 * The native helpers read the native module's state, so forwarding them would
 * consult the wrong session; the logic is reproduced here instead.
 *
 * The server remains the authority on every read and write. These predicates
 * only decide what the console shows and where the router sends people.
 */
export function hasConsoleAccess(): boolean {
  return getSessionState().user?.consoleAccess === true;
}

export function hasPermission(scope?: string | null): boolean {
  if (!scope) return true;
  const user = getSessionState().user;
  // Finance assignments are granted per duty, independently of the materials scope.
  if (scope === 'finance') {
    return hasConsoleAccess() && Array.isArray(user?.financePermissions) && user.financePermissions.length > 0;
  }
  return hasConsoleAccess() && Array.isArray(user?.permissions) && user.permissions.includes(scope);
}