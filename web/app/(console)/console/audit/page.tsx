'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { AuditLogView } from '@/components/console/_ops/audit-log';

/** `/console/audit` — settings scope (native main.js:203). */
export const dynamic = 'force-dynamic';

export default function ConsoleAuditPage() {
  return (
    <ConsoleGate guard={{ scope: 'settings' }}>
      <ConsoleMeta title="操作日志" crumb="操作日志" />
      <div className="wspad">
        <AuditLogView />
      </div>
    </ConsoleGate>
  );
}