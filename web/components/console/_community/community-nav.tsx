'use client';

/**
 * community-nav.tsx — shared module navigation chrome (CONSOLE_COMMUNITY_SPEC.md §2.1).
 *
 * Port of `public/app/console/community-nav.js` (7 lines). This nav belongs to
 * NEITHER branch: the dispatcher prepends it above whichever branch renders, and
 * it always highlights「生日祝福」(active='birthday' hardcoded, D9) — even on
 * legacy or `?program=morning`. The morning page owns its own active='morning' nav.
 *
 * Both links go through ConsoleLink: until `/console/community/birthday` and
 * `/console/community/morning` are registered they are plain anchors (full
 * document load to the native shell); after registration they become Next Links.
 * Never a bare <a href="/console/…"> and never an unconditional router.push.
 */
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { ConsoleLink } from '../console-link';

export type CommunityModuleActive = 'birthday' | 'morning';

export function CommunityNav({ active = 'birthday' }: { active?: CommunityModuleActive }) {
  return (
    <nav className="community-module-nav row-3 row-wrap" aria-label="内建管理模块">
      <ConsoleLink
        href="/console/community/birthday"
        data-slot="button"
        className={cn(buttonVariants({ variant: active === 'birthday' ? 'primary' : 'secondary' }))}
      >
        生日祝福
      </ConsoleLink>
      <ConsoleLink
        href="/console/community/morning"
        data-slot="button"
        className={cn(buttonVariants({ variant: active === 'morning' ? 'primary' : 'secondary' }))}
      >
        早安晚安
      </ConsoleLink>
    </nav>
  );
}