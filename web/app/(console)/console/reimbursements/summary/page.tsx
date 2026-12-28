'use client';

import { Suspense } from 'react';
import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { SkeletonRows } from '@/components/ui/skeleton';
import { SummaryScreen } from '@/components/console/_reimbursements/summary';

/**
 * `/console/reimbursements/summary` — requireFinanceConsole (main.js:190-192).
 * Port of public/app/console/pages/reimbursement-summary.js (423 lines).
 * v3 final approval happens here, per activity; per-request final-approve is
 * rejected by lib/reimbursements/workflow.js:30.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleReimbursementSummaryPage() {
  return (
    <ConsoleGate guard="finance">
      <ConsoleMeta title="活动报销汇总" crumb="活动报销汇总" />
      <Suspense fallback={<div className="wspad"><SkeletonRows count={6} /></div>}>
        <SummaryScreen />
      </Suspense>
    </ConsoleGate>
  );
}