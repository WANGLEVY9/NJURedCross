import type { Metadata } from 'next';
import { SubmitView } from './_submit/submit-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '内容投稿' };

/**
 * `/submit` — NO route guard. The native route table registers this path as a
 * plain `portalPage(() => import('./portal/pages/submit.js'))`; the page itself
 * draws `loginRequiredPanel` for an anonymous visitor (submit.js:597-600), so a
 * signed-out request still returns 200 with the page head and the login panel.
 * Wrapping this in PortalGate would turn that into a redirect and lose the face.
 *
 * The route shell is the only server component: every read goes through
 * lib/api.ts in the browser (NOTES §5), so SSR paints the head and the skeleton.
 */
export default function SubmitPage() {
  return <SubmitView />;
}