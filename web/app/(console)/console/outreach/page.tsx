'use client';

import { Suspense } from 'react';
import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { SkeletonRows } from '@/components/ui/skeleton';
import { OutreachDispatcher } from '@/components/console/_outreach/dispatcher';

/**
 * `/console/outreach` — requireConsoleScope('outreach')（main.js:199）。
 * 标题与面包屑逐字取自 outreach.js:2110-2111。九个 tab 由 dispatcher 选择，
 * 见 CONSOLE_OUTREACH_SPEC.md §0。外壳照 reimbursements/page.tsx 的三层。
 */
export const dynamic = 'force-dynamic';

export default function ConsoleOutreachPage() {
  return (
    <ConsoleGate guard={{ scope: 'outreach' }}>
      <ConsoleMeta title="宣传管理" crumb="宣传管理" />
      <Suspense fallback={<SkeletonRows count={4} />}>
        <OutreachDispatcher />
      </Suspense>
    </ConsoleGate>
  );
}