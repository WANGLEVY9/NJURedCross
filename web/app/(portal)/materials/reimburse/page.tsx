import type { Metadata } from 'next';
import { PortalGate } from '@/components/portal/gate';
import { ReimbursementsView } from '../../reimbursements/_reimbursements/view';

export const dynamic = 'force-dynamic';

/** The root layout owns the ` · 南京大学红十字会` suffix (native main.js:302). */
export const metadata: Metadata = { title: '财务报销' };

/**
 * `/materials/reimburse` — main.js:150, guard `requirePortalSession`, handler
 * `portal/pages/materials-reimburse.js`, whose entire body is
 * `export { default } from './reimbursements.js'`. It is the SAME page as
 * `/reimbursements` (main.js:163, same guard), not a variant.
 *
 * So this shell reuses the already-migrated view read-only: no copy of the
 * reimbursement workflow lives here and nothing under `_reimbursements/**` is
 * modified. The view derives its telemetry route from `usePathname()`
 * (`_reimbursements/view.tsx:100-101`) and hard-marks `finance` active in its own
 * service nav, both of which are already correct at this path.
 *
 * PortalGate reproduces requirePortalSession: `/login?next=%2Fmaterials%2Freimburse`.
 */
export default function MaterialsReimbursePage() {
  return (
    <PortalGate>
      <ReimbursementsView />
    </PortalGate>
  );
}