'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { ReviewQueue } from '@/components/console/_materials/subroutes/review-queue';
import { RETURNS_REVIEW } from '@/components/console/_materials/subroutes/review-config';

/**
 * `/console/materials/returns` — requireConsoleScope('materials') (main.js:188).
 * Title is materials-return-review.js:59. Native returns no crumb, so only the
 * title is handed to ConsoleMeta — do not invent a crumb (spec §0.2).
 */
export const dynamic = 'force-dynamic';

export default function ConsoleMaterialsReturnsPage() {
  return (
    <ConsoleGate guard={{ scope: 'materials' }}>
      <ConsoleMeta title="归还核对" />
      <ReviewQueue config={RETURNS_REVIEW} />
    </ConsoleGate>
  );
}