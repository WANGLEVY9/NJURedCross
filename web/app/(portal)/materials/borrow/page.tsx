import type { Metadata } from 'next';
import { BorrowView } from './_borrow/borrow-view';

export const dynamic = 'force-dynamic';

/** The root layout owns the ` · 南京大学红十字会` suffix (native main.js:302). */
export const metadata: Metadata = { title: '物资借用' };

/**
 * `/materials/borrow` — main.js:148 registers a plain portalPage loader: no
 * guard, and not even wrapped in `materialsRoute` (which is itself the identity
 * function `(loader) => loader`, main.js:82). There is no materials feature flag.
 * The signed-out face is the in-page loginRequiredPanel, so this route must NOT
 * mount PortalGate.
 *
 * Every read goes through lib/api.ts in the browser (NOTES §5); SSR paints the
 * header and the catalog's loading state only.
 */
export default function MaterialsBorrowPage() {
  return <BorrowView />;
}