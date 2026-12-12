'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { AgentView } from '@/components/console/_ops/agent-view';

/** `/console/agent` — session guard, no scope门 (native main.js:183). */
export const dynamic = 'force-dynamic';

export default function ConsoleAgentPage() {
  return (
    <ConsoleGate guard="session">
      <ConsoleMeta title="工作助手" crumb="工作助手" />
      <div className="wspad">
        <AgentView />
      </div>
    </ConsoleGate>
  );
}