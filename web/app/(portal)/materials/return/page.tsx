import type { Metadata } from 'next';
import { ReturnView } from './_return/return-view';

export const dynamic = 'force-dynamic';

/** The root layout owns the ` · 南京大学红十字会` suffix (native main.js:302). */
export const metadata: Metadata = { title: '物资归还' };

/**
 * `/materials/return` — main.js:149 wraps the loader in `materialsRoute`, which is
 * `(loader) => loader` (main.js:82): no guard and no feature flag. The signed-out
 * face is the in-page loginRequiredPanel, so this route must NOT mount PortalGate.
 *
 * `/materials/inbound` redirects here (main.js:152); this page owns no inbound
 * behaviour of its own.
 */
export default function MaterialsReturnPage() {
  return <ReturnView />;
}