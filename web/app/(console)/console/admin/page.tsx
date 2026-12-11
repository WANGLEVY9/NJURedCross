'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { AdminCenterView } from '@/components/console/_ops/admin-center';

/**
 * `/console/admin` — session guard (native main.js:181). The status and audit
 * views inside it are additionally scope-gated by the view list itself.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleAdminPage() {
  return (
    <ConsoleGate guard="session">
      <ConsoleMeta title="管理员中心" crumb="管理员中心" />
      <div className="wspad">
        <AdminCenterView />
      </div>
    </ConsoleGate>
  );
}