'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { IntakeConsole } from '@/components/console/_materials/subroutes/intake';

/**
 * `/console/materials/intake` — requireConsoleScope('materials') (main.js:193).
 * Title and crumb are materials-intake.js:257. `?applicationId=` is only a
 * selection hint (materials-intake.js:247-256), so the reader sits in Suspense.
 */
export const dynamic = 'force-dynamic';

function IntakeRoute() {
  const searchParams = useSearchParams();
  return <IntakeConsole linkedApplicationId={searchParams.get('applicationId')} />;
}

export default function ConsoleMaterialsIntakePage() {
  return (
    <ConsoleGate guard={{ scope: 'materials' }}>
      <ConsoleMeta title="出入库登记" crumb="出入库登记" />
      <Suspense fallback={null}>
        <IntakeRoute />
      </Suspense>
    </ConsoleGate>
  );
}