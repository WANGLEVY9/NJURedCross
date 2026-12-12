/**
 * Portal navigation contract — ported from public/app/portal/navigation.js.
 *
 * Strangler rule: only routes in MIGRATED_ROUTES exist in this Next app. Every
 * other href must stay a plain anchor so nginx serves it from the native shell;
 * client-side routing to an unmigrated route would 404.
 */

export interface PortalNavItem {
  path: string;
  label: string;
  shortLabel: string;
  iconName: string;
  description: string;
}

export const PORTAL_NAV: readonly PortalNavItem[] = [
  { path: '/events', label: '活动广场', shortLabel: '活动', iconName: 'calendar', description: '发现活动、报名参与与现场签到' },
  { path: '/outreach', label: '宣传广场', shortLabel: '投稿', iconName: 'megaphone', description: '投稿专栏、影像作品、任务申领与宣传展示四大板块' },
  { path: '/community', label: '内建广场', shortLabel: '同伴', iconName: 'heart', description: '生日祝福与早安晚安，让同伴更亲近' },
  { path: '/materials', label: '物资广场', shortLabel: '物资', iconName: 'box', description: '办理财务报销、物资借还与场地借用' },
  { path: '/me', label: '会员中心', shortLabel: '我的', iconName: 'user', description: '个人资料、参与记录与账号设置' },
];

export const PORTAL_HOME = { path: '/', label: '主页', iconName: 'door' } as const;

/** Header order: 主页 then the five plazas, exactly as the native shell. */
export const PORTAL_HEADER_LINKS: readonly { path: string; label: string; iconName: string }[] = [PORTAL_HOME, ...PORTAL_NAV];

export function portalSection(path: string): string | null {
  if (path === '/workflow-events' || path === '/events' || path.startsWith('/events/')) return '/events';
  if (path === '/submit' || path === '/photos' || path === '/outreach' || path === '/showcase' || path === '/tasks') return '/outreach';
  if (path === '/warmth' || path === '/community' || path === '/morning' || path.startsWith('/morning/')) return '/community';
  if (path === '/materials' || path.startsWith('/materials/') || path === '/reimbursements') return '/materials';
  if (['/me', '/status', '/change-password', '/login', '/register', '/verify-email', '/reset-password'].includes(path)) return '/me';
  return null;
}

export const MIGRATED_ROUTES: ReadonlySet<string> = new Set([
  '/',
  '/events',
  '/workflow-events',
  '/outreach',
  '/materials',
  '/community',
  '/warmth',
  '/morning',
  '/morning/plaza',
  '/morning/invite-feedback',
  '/tasks',
  '/showcase',
  '/reimbursements',
  '/materials/borrow',
  '/materials/return',
  '/materials/reimburse',
  '/materials/rooms',
  /* Server-side redirect to /materials/return; registered so the deep link hits
     the Next redirect rather than falling through to nginx. */
  '/materials/inbound',
  '/about',
  '/status',
  '/login',
  '/register',
  '/verify-email',
  '/reset-password',
  '/change-password',
  '/games/climate',
  '/games/uno',
  '/submit',
  '/photos',
  '/me',
]);

/** The two dynamic portal routes (main.js:146, :156); neither has children. */
const MIGRATED_DYNAMIC = /^\/(?:morning\/plaza|events)\/[^/]+$/;

/** Accepts a full href: query and hash never decide whether a route migrated. */
export function isMigrated(href: string): boolean {
  if (!href.startsWith('/')) return false;
  const path = href.split('?')[0].split('#')[0];
  return MIGRATED_ROUTES.has(path) || MIGRATED_DYNAMIC.test(path);
}

/**
 * Leave the Next app for a route nginx still serves from the native shell.
 * The only place that hands a relative href to location.assign: Next's lint rule
 * matches literal destinations only, so a variable href passes it silently and
 * this boundary has to be kept by convention, not by the linter.
 */
export function leaveTo(href: string): void {
  window.location.assign(href);
}

export interface FooterLink {
  path: string;
  label: string;
}

export interface FooterGroup {
  title: string;
  links: readonly FooterLink[];
}

const PARTICIPATE = new Set(['/events', '/outreach', '/community', '/materials']);

export const PORTAL_FOOTER_GROUPS: readonly FooterGroup[] = [
  { title: '参与公益', links: PORTAL_NAV.filter((item) => PARTICIPATE.has(item.path)) },
  {
    title: '个人服务',
    links: [
      { path: '/me', label: '会员中心' },
      { path: '/status', label: '按报名编号查询' },
    ],
  },
  {
    title: '了解平台',
    links: [
      { path: '/', label: '主页' },
      { path: '/about', label: '关于平台' },
      { path: '/console/overview', label: '运营管理端' },
    ],
  },
];

export const PORTAL_FOOTER_BAR = {
  organisation: '南京大学红十字会 · 校园公益服务平台',
  icp: '粤ICP备2026182932号',
  icpHref: 'https://beian.miit.gov.cn/',
  values: '人道 · 博爱 · 奉献',
} as const;

export const PORTAL_BRAND = {
  motto: '让每一次参与，都有回应。',
  description: '从急救培训、无偿献血宣传到校园志愿服务，与我们一起，让关怀成为日常。',
  emblem: '/assets/nju-red-cross-emblem-128.webp',
  ariaLabel: '南京大学红十字会首页',
} as const;

/**
 * Read projections warmed on pointerenter/focus. Module warming is Next's own
 * <Link> prefetch for migrated routes; unmigrated routes are skipped because the
 * native shell warms its modules after the full document load.
 *
 * The native table (public/app/portal/shell.js:27-34) warms three endpoints the
 * pages never read: /community asked for the console-only community overview,
 * and the outreach and materials hubs are compile-time constants with no request
 * at all. Warming them costs a round trip and, for /community, a 403 for signed
 * out visitors. Each entry here is the request that route actually makes first.
 */
export const PORTAL_PREFETCH: Readonly<Record<string, readonly string[]>> = {
  '/': ['/api/public/overview'],
  '/events': ['/api/public/events'],
  '/outreach': [],
  '/community': ['/api/public/warmth/capabilities'],
  '/warmth': ['/api/public/warmth/capabilities'],
  '/materials': [],
  '/me': ['/api/portal/workflow/me', '/api/auth/account'],
};

/** Active marking: nav/dock match the section, footer matches the exact path. */
export function isNavActive(href: string, pathname: string): boolean {
  return href === portalSection(pathname) || href === pathname;
}

export function isFooterActive(href: string, pathname: string): boolean {
  return href === pathname;
}