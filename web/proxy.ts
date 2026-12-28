import { NextResponse, type NextRequest } from 'next/server';

/**
 * Per-request CSP nonce.
 *
 * The platform policy is `script-src 'self'; style-src 'self'` (see
 * lib/http/response.js). React SSR needs inline bootstrap scripts and Next
 * injects inline styles, so this middleware mints a fresh nonce per request,
 * puts the policy on the *request* headers (Next reads it from there and
 * nonces its own scripts/styles automatically) and mirrors it on the response.
 *
 * Consequences for page authors:
 *  - pages must render dynamically (`await connection()` / `headers()` /
 *    `export const dynamic = 'force-dynamic'`); a statically prerendered page
 *    cannot carry a per-request nonce, and PPR is incompatible with nonce CSP;
 *  - never rely on a React `style={{ … }}` prop for anything visible: SSR style
 *    attributes cannot be nonced. Use Tailwind classes, or CSSOM through
 *    `lib/use-css-vars.ts` / Motion / WAAPI after mount;
 *  - the native shell can adopt the same nonce by reading `x-nonce` (see
 *    web/NOTES.md) — no native file is modified by this foundation.
 */
const isDev = process.env.NODE_ENV === 'development';

function boxUploadOrigin(): string {
  const raw = String(process.env.NJUBOX_SERVER_URL || 'https://box.nju.edu.cn').trim();
  try {
    return new URL(raw).origin;
  } catch {
    return 'https://box.nju.edu.cn';
  }
}

function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    // 'strict-dynamic' lets the nonced bootstrap load the rest of the bundle.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    // React renders some inline styles during hydration; dev needs the escape
    // hatch for the overlay/HMR styles. Production stays nonce-only.
    `style-src 'self' 'nonce-${nonce}'${isDev ? " 'unsafe-inline'" : ''}`,
    // <style> elements must carry the nonce. Style *attributes* cannot: React
    // and Radix emit structural ones during SSR (visually hidden form controls,
    // tab outline, animation-duration resets). Allowing attributes only keeps
    // the element policy strict instead of a blanket 'unsafe-inline'.
    `style-src-elem 'self' 'nonce-${nonce}'${isDev ? " 'unsafe-inline'" : ''}`,
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    `connect-src 'self' ${boxUploadOrigin()}${isDev ? ' ws: wss:' : ''}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  // Surface detection mirrors public/app/main.js: /console and /admin are the
  // console shell, everything else is the portal.
  const pathname = request.nextUrl.pathname;
  requestHeaders.set('x-pathname', pathname);
  requestHeaders.set('x-surface', pathname.startsWith('/console') || pathname.startsWith('/admin') ? 'console' : 'portal');

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  response.headers.set('x-nonce', nonce);
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  return response;
}

export const config = {
  matcher: [
    {
      // Everything except the API surface (the native server owns it), Next's
      // static assets and public files. Prefetches skip the nonce work.
      source: '/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|webmanifest|js|css|map)$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};