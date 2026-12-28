'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { VolunteersBoard } from '@/components/console/_activity/volunteers-board';

/**
 * `/console/volunteers` — events scope (native main.js `requireConsoleScope('events')`).
 * Not a rail section: navigation.js:20 aliases it to 活动管理, and it is reached
 * through that workspace's project tabs. Title and crumb are volunteers.js:317-318.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleVolunteersPage() {
  return (
    <ConsoleGate guard={{ scope: 'events' }}>
      <ConsoleMeta title="志愿服务" crumb="活动管理 · 服务记录核对" />
      <div className="wspad wspad--wide">
        <VolunteersBoard />
      </div>
    </ConsoleGate>
  );
}