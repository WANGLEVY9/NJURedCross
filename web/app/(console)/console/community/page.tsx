'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { CommunityModule } from '@/components/console/_community/community-module';

/**
 * `/console/community` — requireConsoleScope('community') (main.js:201).
 * The dispatcher renders legacy or birthday at runtime (§1.2); title/crumb are
 * community-legacy.js:577 / community-birthday.js:1556 (both「内建管理」).
 */
export const dynamic = 'force-dynamic';

export default function ConsoleCommunityPage() {
  return (
    <ConsoleGate guard={{ scope: 'community' }}>
      <ConsoleMeta title="内建管理" crumb="内建管理" />
      <CommunityModule />
    </ConsoleGate>
  );
}