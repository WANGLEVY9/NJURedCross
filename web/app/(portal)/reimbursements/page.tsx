import type { Metadata } from 'next';
import { PortalGate } from '@/components/portal/gate';
import { ReimbursementsView } from './_reimbursements/view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '财务报销' };

/**
 * `/reimbursements` — requirePortalSession (main.js:163). The native page also
 * keeps a signed-out face (reimbursements.js:19 loginRequiredPanel) for a session
 * lost mid-view; the guard handles the initial redirect.
 *
 * The route shell is the only server component here: every read goes through
 * lib/api.ts in the browser (NOTES §5), so the view is a client component and
 * SSR only paints the gate's skeleton.
 */
export default function ReimbursementsPage() {
  return (
    <PortalGate>
      <ReimbursementsView />
    </PortalGate>
  );
}