/**
 * Console route registry — the console half of the strangler boundary.
 *
 * `lib/navigation.ts` (frozen, main-agent owned) tracks the routes the *portal*
 * shell may link to with Next's router. Console chrome links to console routes,
 * so it needs its own registry: a console route that exists in this app may use
 * the client router, everything else must stay a plain anchor so nginx hands the
 * document back to the native shell. `/console/login` lives in the chrome-free
 * `(console-auth)` group rather than `(console)`, and is registered all the same.
 *
 * Section labels, groups, icons, scopes and legacy-alias resolution are NOT
 * redeclared here — they come from `@njuredcross/shared/console-sections`,
 * which forwards `public/app/console/navigation.js` verbatim.
 */
/**
 * Routes that exist in this Next app. A page agent adds its own path here only
 * through the main agent (see CONSOLE_FOUNDATION_SPEC.md §2); until then the
 * rail still links to it with a full document load, which nginx serves from the
 * native shell.
 */
export const CONSOLE_MIGRATED_ROUTES: ReadonlySet<string> = new Set([
  '/console',
  '/admin',
  '/console/login',
  '/console/overview',
  '/console/admin',
  '/console/settings',
  '/console/audit',
  '/console/calendar',
  '/console/events',
  '/console/workflow',
  '/console/volunteers',
  '/console/feedback',
  '/console/gallery',
  '/console/messages',
  '/console/outreach',
  '/console/showcase',
  '/console/community',
  '/console/community/birthday',
  '/console/community/morning',
  '/console/reimbursements',
  '/console/reimbursements/ledger',
  '/console/reimbursements/summary',
  '/console/materials',
  '/console/materials/returns',
  '/console/materials/rooms',
  '/console/materials/intake',
  '/console/materials/inbound',
  '/console/agent',
  '/console/data',
]);

/**
 * Accepts a full href: query and hash never decide whether a route migrated.
 * Deliberately does NOT consult `lib/navigation.ts`'s portal registry: a portal
 * route reached from the console must always be a full document load, because
 * the two surfaces carry two style bundles and two shells (native main.js:44-52).
 */
export function isConsoleMigrated(href: string): boolean {
  if (!href.startsWith('/')) return false;
  return CONSOLE_MIGRATED_ROUTES.has(href.split('?')[0].split('#')[0]);
}

/**
 * First-screen reads warmed on hover/focus, copied from
 * `public/app/console/shell.js:35-44`. Only the expensive projections are
 * listed, and warming stays gated on a live session (native `prefetchRead`).
 */
export const CONSOLE_NAV_PREFETCH: Readonly<Record<string, readonly string[]>> = {
  '/console/events': ['/api/volunteer/workflow/catalog'],
  '/console/overview': ['/api/notifications/overview', '/api/events/overview', '/api/materials/overview'],
  '/console/materials': ['/api/materials/overview'],
  '/console/outreach': ['/api/outreach/overview'],
  '/console/community': ['/api/community/overview', '/api/community/submissions'],
  '/console/feedback': ['/api/console/feedback'],
  '/console/audit': ['/api/audit/logs?limit=50'],
  '/console/volunteers': ['/api/volunteer/overview'],
};

/** Idle-time module warming (native shell.js:155-162): the three likeliest next stops. */
export const CONSOLE_IDLE_WARM: readonly string[] = ['/console/events', '/console/overview', '/console/admin'];

/** The mobile dock keeps three shortcuts plus 「全部模块」 (native shell.js:143-147). */
export const CONSOLE_DOCK_PATHS: readonly string[] = ['/console/overview', '/console/admin', '/console/events'];

/** Notification view → rail path (native shell.js:60-68, `VIEW_ROUTES`). */
export const CONSOLE_VIEW_ROUTES: Readonly<Record<string, string>> = {
  materials: '/console/materials',
  activities: '/console/events',
  events: '/console/events',
  services: '/console/volunteers',
  volunteers: '/console/volunteers',
  outreach: '/console/outreach',
  community: '/console/community',
};

/** The workspace brand and breadcrumb root (native shell.js:189, :706). */
export const CONSOLE_HOME = '/console/overview';
export const CONSOLE_WORKSPACE_NAME = '南京大学红十字会 · 26–27 学年';