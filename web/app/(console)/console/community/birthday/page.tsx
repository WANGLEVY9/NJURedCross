'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { CommunityModule } from '@/components/console/_community/community-module';

/**
 * `/console/community/birthday` — alias route (main.js:161) handled by the SAME
 * `console/pages/community.js` dispatcher, guard requireConsoleScope('community').
 * It renders the identical CommunityModule, NOT a separate page (§1.1).
 */
export const dynamic = 'force-dynamic';

export default function ConsoleCommunityBirthdayPage() {
  return (
    <ConsoleGate guard={{ scope: 'community' }}>
      <ConsoleMeta title="内建管理" crumb="内建管理" />
      <CommunityModule />
    </ConsoleGate>
  );
}