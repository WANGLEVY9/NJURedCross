'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { DataView } from '@/components/console/_ops/data-view';

/** `/console/data` — data scope (native main.js:202). */
export const dynamic = 'force-dynamic';

export default function ConsoleDataPage() {
  return (
    <ConsoleGate guard={{ scope: 'data' }}>
      <ConsoleMeta title="数据中心" crumb="数据中心" />
      <div className="wspad wspad--wide">
        <DataView />
      </div>
    </ConsoleGate>
  );
}