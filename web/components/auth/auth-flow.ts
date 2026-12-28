/**
 * Auth-flow semantics shared by all six authentication routes.
 *
 * Ports of public/app/portal/auth-flow.js (safePortalNext),
 * public/app/portal/campus-login.js (both identifier builders) and
 * public/app/shared/staff-declaration.js. Those three native modules have no
 * `@njuredcross/shared` forward yet, so the rules are reproduced here verbatim;
 * the server enforces the same ones (lib/identity/api.js:180, :331).
 */

export const CAMPUS_DOMAINS = ['smail.nju.edu.cn', 'nju.edu.cn'] as const;

/** The choice list is hardcoded in all three native forms, not read from config. */
export const DOMAIN_OPTIONS = [
  { value: 'smail.nju.edu.cn', label: '@smail.nju.edu.cn（学生邮箱）' },
  { value: 'nju.edu.cn', label: '@nju.edu.cn' },
];

export const DEFAULT_DOMAIN = 'smail.nju.edu.cn';

/** Only same-origin portal destinations are valid after member authentication. */
export function safePortalNext(value: string | null | undefined, fallback: string | null = '/me'): string | null {
  const path = String(value || '');
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point of this open-redirect guard
  if (!path.startsWith('/') || /^\/[/\\]/.test(path) || /[\\\x00-\x1f]/.test(path) || /%5c/i.test(path)) return fallback;
  if (/^\/(console|admin)(?:\/|\?|$)/.test(path)) return fallback;
  return path;
}

/**
 * login.js:36-39 — a console account may keep a crafted-looking `/console` next,
 * but a member never reaches the console through `next`. The console branch
 * deliberately skips the `%5c` and double-slash checks safePortalNext applies.
 */
export function safeLoginNext(next: string, consoleAccess: boolean): string | null {
  // eslint-disable-next-line no-control-regex -- same guard as safePortalNext; the console branch only skips the %5c and double-slash checks
  if (consoleAccess && next.startsWith('/console') && !/[\\\x00-\x1f]/.test(next)) return next;
  return safePortalNext(next, null);
}

export function campusLoginIdentifier(value: string, domain: string): string {
  if (!CAMPUS_DOMAINS.includes(domain as (typeof CAMPUS_DOMAINS)[number])) throw new Error('请选择校园邮箱后缀。');
  const text = String(value || '').trim();
  // Browser autofill may supply the previously saved full campus address.
  const match = text.match(/^(\d{6,20})(?:@(smail\.nju\.edu\.cn|nju\.edu\.cn))?$/i);
  if (!match) throw new Error('请填写6～20位数字学号。');
  return `${match[1]}@${match[2]?.toLowerCase() || domain}`;
}

/** The operations gate also accepts legacy names/accounts and complete emails. */
export function administratorLoginIdentifier(value: string, domain: string = DEFAULT_DOMAIN): string {
  const text = String(value || '').trim();
  return /^\d{6,20}$/.test(text) ? campusLoginIdentifier(text, domain) : text;
}

export function staffEmailDomains(values: unknown): string[] {
  const list = Array.isArray(values) ? values : [];
  return [
    ...new Set(
      list
        .map((value) => String(value).trim().toLowerCase())
        .filter((value) => /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/.test(value)),
    ),
  ];
}

export function requiresStaffDeclaration(email: string, domains: unknown): boolean {
  return staffEmailDomains(domains).includes(String(email).split('@').at(-1)?.toLowerCase() ?? '');
}

export type StaffAnswer = '是' | '否' | '未确认';

/** Self-declaration is profile data and never grants an account role. */
export function staffDeclaration(value: unknown): StaffAnswer {
  return value === '是' || value === '否' || value === '未确认' ? value : '未确认';
}