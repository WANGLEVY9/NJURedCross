import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import type { Surface } from '@njuredcross/shared';
import { DEFAULT_THEME } from '@njuredcross/shared';
import { OverlayHost } from '@/components/ui/overlay';
import { TooltipProvider } from '@/components/ui/tooltip';
import { themeBootstrapSource } from '@/lib/preferences';
import { NonceRegistrar } from '@/lib/csp-nonce';
import { ThemeProvider } from '@/lib/themes';
import './globals.css';

/**
 * A per-request CSP nonce requires a per-request render: never statically
 * prerender a page that carries the policy (PPR is incompatible with it).
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    default: '南京大学红十字会',
    template: '%s · 南京大学红十字会',
  },
  description: '南京大学红十字会校园公益服务平台，提供活动报名、志愿服务记录、物资借还、作品投稿和同伴活动。',
  applicationName: 'NJU Red Cross',
  // Same mark as the native shell (public/index.html); /assets/* stays native.
  icons: { icon: [{ url: '/assets/mark.svg', type: 'image/svg+xml' }] },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#fbf6f2',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  await connection();
  const requestHeaders = await headers();
  const nonce = requestHeaders.get('x-nonce') ?? undefined;
  const surface: Surface = requestHeaders.get('x-surface') === 'console' ? 'console' : 'portal';
  const defaultTheme = DEFAULT_THEME[surface];

  return (
    <html
      lang="zh-CN"
      data-surface={surface}
      data-theme={defaultTheme}
      data-motion="full"
      data-density={surface === 'console' ? 'compact' : 'comfortable'}
      suppressHydrationWarning
    >
      <head>
        {/* Pre-paint preference application. Nonce'd, so it satisfies the
            strict script-src policy; it only writes data-* attributes. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeBootstrapSource(surface, defaultTheme) }} />
      </head>
      <body className="min-h-dvh bg-bg font-ui text-ink antialiased">
        <NonceRegistrar nonce={nonce} />
        <ThemeProvider surface={surface}>
          <TooltipProvider delayDuration={220}>
            {children}
            <OverlayHost />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
