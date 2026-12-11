'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { ReviewQueue } from '@/components/console/_materials/subroutes/review-queue';
import { INBOUND_REVIEW } from '@/components/console/_materials/subroutes/review-config';

/**
 * `/console/materials/inbound` — requireConsoleScope('materials') (main.js:194).
 * Title is materials-inbound-review.js:56. Native returns no crumb (spec §0.2).
 */
export const dynamic = 'force-dynamic';

export default function ConsoleMaterialsInboundPage() {
  return (
    <ConsoleGate guard={{ scope: 'materials' }}>
      <ConsoleMeta title="入库申请核对" />
      <ReviewQueue config={INBOUND_REVIEW} />
    </ConsoleGate>
  );
}