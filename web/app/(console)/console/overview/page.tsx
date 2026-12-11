'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { OverviewView } from '@/components/console/_ops/overview-view';

/**
 * `/console/overview` — session guard (native main.js:186). This is also the
 * landing surface for every console scope denial, so the view reads
 * `?forbidden=<scope>` and explains it (SPEC §4).
 */
export const dynamic = 'force-dynamic';

export default function ConsoleOverviewPage() {
  return (
    <ConsoleGate guard="session">
      <ConsoleMeta title="总览" crumb="总览" />
      <div className="wspad">
        <OverviewView />
      </div>
    </ConsoleGate>
  );
}