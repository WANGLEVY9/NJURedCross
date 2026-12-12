import type { Metadata } from 'next';
import { PortalGate } from '@/components/portal/gate';
import { MeView } from './_me/me-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '会员中心' };

/**
 * `/me` — main.js registers it behind `requirePortalSession`, which the existing
 * `PortalGate` reproduces (`/login?next=%2Fme`). The view only mounts once a
 * session is confirmed; SSR paints the gate's skeleton and nothing else.
 *
 * Native me.js is a dispatcher over me-birthday.js / me-legacy.js chosen by
 * `birthdayAvailable()`; that probe is a public API read, so it stays in the
 * browser (see _me/me-data.ts) rather than becoming a server-side flag.
 */
export default function MePage() {
  return (
    <PortalGate>
      <MeView />
    </PortalGate>
  );
}