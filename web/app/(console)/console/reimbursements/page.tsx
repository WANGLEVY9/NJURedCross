'use client';

import { Suspense } from 'react';
import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ReimbursementDispatcher } from '@/components/console/_reimbursements/dispatcher';

/**
 * `/console/reimbursements` — requireFinanceConsole (main.js:190-192).
 * Title and crumb are reimbursements.js:156. The dispatcher chooses between the
 * initial-review queue and the finance workspace; see CONSOLE_REIMBURSEMENTS_SPEC.md.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleReimbursementsPage() {
  return (
    <ConsoleGate guard="finance">
      <ConsoleMeta title="财务报销" crumb="报销审核" />
      <Suspense fallback={<SkeletonRows count={4} />}>
        <ReimbursementDispatcher />
      </Suspense>
    </ConsoleGate>
  );
}