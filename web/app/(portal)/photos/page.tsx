import type { Metadata } from 'next';
import { PhotosView } from './_photos/photos-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '影像库' };

/**
 * main.js:165 registers `/photos` as a bare `portalPage(() => import('./portal/pages/photos.js'))`
 * with no `guard`, so there is no `PortalGate` here: an anonymous visitor gets a
 * 200, the page head, and the in-page `loginRequiredPanel` equivalent
 * (`PortalLoginPanel`), exactly as photos.js:850 renders it. The library itself is
 * the caller's own (`GET /api/public/media`), so it only loads once the soft
 * session gate reports a signed-in account.
 */
export default function PhotosPage() {
  return <PhotosView />;
}