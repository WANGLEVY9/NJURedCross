'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { MorningView } from '@/components/console/_community/morning-view';

/**
 * `/console/community/morning` — 温暖连接 · 早安晚安管理.
 *
 * Native route table: `consolePage(() => import('./console/pages/morning.js'))`
 * with `guard: requireConsoleScope('community')`, so the gate is exactly
 * `{ scope: 'community' }` — no extra capability gate (the morning desk is not
 * behind the birthday capabilities flag).
 *
 * Title/crumb come from morning.js:941 through the frozen ConsoleMeta mechanism
 * every console page uses; a client component cannot export `metadata`.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleCommunityMorningPage() {
  return (
    <ConsoleGate guard={{ scope: 'community' }}>
      <ConsoleMeta title="早安晚安管理" crumb="早安晚安管理" />
      <MorningView />
    </ConsoleGate>
  );
}