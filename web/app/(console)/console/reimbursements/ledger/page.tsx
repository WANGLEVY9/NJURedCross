'use client';

import { Suspense } from 'react';
import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { SkeletonRows } from '@/components/ui/skeleton';
import { ReimbursementLedger } from '@/components/console/_reimbursements/ledger';

/**
 * `/console/reimbursements/ledger` — requireFinanceConsole (main.js:190-192).
 * Port of public/app/console/pages/reimbursement-ledger.js (107 lines).
 * Not a dispatcher: this URL always renders the ledger. Title is the native
 * module's returned `title` (:106).
 */
export const dynamic = 'force-dynamic';

export default function ConsoleReimbursementLedgerPage() {
  return (
    <ConsoleGate guard="finance">
      <ConsoleMeta title="报销台账" crumb="报销台账" />
      <Suspense fallback={<SkeletonRows count={4} />}>
        <ReimbursementLedger />
      </Suspense>
    </ConsoleGate>
  );
}