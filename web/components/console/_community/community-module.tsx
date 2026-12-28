'use client';

/**
 * community-module.tsx — the dispatcher (CONSOLE_COMMUNITY_SPEC.md §1.2).
 *
 * Port of `public/app/console/pages/community.js` (9 lines):
 *   enabled = (program !== 'morning') && birthdayAvailable()
 *   module  = enabled ? community-birthday : community-legacy
 *   page.node.prepend(communityModuleNav('birthday'))
 *
 * The module nav is shared chrome rendered ABOVE whichever branch wins. While
 * the capabilities gate is unsettled only shell skeleton shows — no business
 * subtree is mounted early (FOUNDATION §1.2). Any gate failure/timeout silently
 * selects legacy (§1.3); `?program=morning` short-circuits to legacy with zero
 * capabilities requests (§1.2, acceptance A2).
 */
import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { SkeletonBlock, SkeletonMetrics, SkeletonRows } from '@/components/ui/skeleton';
import { observePageResources } from '@/lib/telemetry';
import { CommunityNav } from './community-nav';
import { useBirthdayAvailable } from './use-birthday-available';
import { useCommunityPaint } from './community-bits';
import { CommunityLegacy } from './community-legacy';
import { CommunityBirthday } from './community-birthday';

export function CommunityModule() {
  const searchParams = useSearchParams();
  const program = searchParams.get('program');
  const gate = useBirthdayAvailable(program);
  useCommunityPaint();

  useEffect(() => observePageResources(), []);

  return (
    <div className="wspad wspad--wide community-module">
      <CommunityNav active="birthday" />
      {!gate.settled ? (
        <div className="stack-6" role="status" aria-label="正在加载内建管理">
          <SkeletonBlock className="min-h-16" />
          <SkeletonMetrics count={4} />
          <SkeletonRows count={6} />
        </div>
      ) : gate.enabled ? (
        <CommunityBirthday />
      ) : (
        <CommunityLegacy />
      )}
    </div>
  );
}