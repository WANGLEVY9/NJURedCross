'use client';

import { Suspense } from 'react';
import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { MaterialsConsole } from '@/components/console/_materials/materials';

/**
 * `/console/materials` — requireConsoleScope('materials') (main.js:187).
 * Title and crumb are navigation.js:10.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleMaterialsPage() {
  return (
    <ConsoleGate guard={{ scope: 'materials' }}>
      <ConsoleMeta title="物资管理" crumb="物资管理" />
      <Suspense fallback={null}>
        <MaterialsConsole />
      </Suspense>
    </ConsoleGate>
  );
}