'use client';

/**
 * 场地借用 (`/materials/rooms`) — port of public/app/portal/pages/materials-rooms.js.
 *
 * This is a DELIBERATE under-construction placeholder, not a defect: the native
 * page issues no request, reads no session and renders one raised panel holding
 * emptyState(door) plus the 临时安排 info notice. It is ported faithfully rather
 * than "fixed" — no room list, no booking form and no invented availability data.
 *
 * main.js:151 wraps the loader in `materialsRoute` (the identity function,
 * main.js:82), so there is no guard and no feature flag.
 */
import { Letterhead } from '@/components/portal/service-letterhead';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { EmptyState } from '@/components/ui/empty-state';
import { Notice } from '@/components/ui/notice';
import { Panel } from '@/components/ui/panel';
import { shellIcon } from '@/components/shell/icons';
import { useReducedMotion } from '@/lib/motion';
import { timeBrowserPhase } from '@/lib/telemetry';
import { BackToPlaza } from '../../borrow/_borrow/bits';
import { MaterialServiceNav } from '../../borrow/_borrow/service-nav';

const DoorIcon = shellIcon('door');

const INTRO = '借用校内活动室，用于培训、会议与小型活动。';

export function RoomsView() {
  const pathname = usePathname();
  const route = pathname || '/materials/rooms';
  const reduced = useReducedMotion();

  useEffect(() => {
    void timeBrowserPhase(
      route,
      'paint',
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    );
  }, [route]);

  return (
    <div className="view msub-page shell-container" data-reduced={reduced ? 'true' : undefined}>
      <div className="msub-formpage">
        <MaterialServiceNav active="venue" />
        <header className="msub-head stack-3 letter-title">
          <Letterhead service="/materials/rooms" />
          <BackToPlaza />
          <p className="t-label msub-head__label">物资广场 · 场地</p>
          <h1 className="t-h1 msub-head__title">场地借用</h1>
          <p className="msub-prose">{INTRO}</p>
        </header>
        <Panel>
          <div className="stack-4">
            <EmptyState
              icon={DoorIcon}
              title="活动室预约功能建设中"
              description="场地清单、可借时段与预约登记正在整理中，稍后开放。"
            />
            <Notice tone="info" title="临时安排">
              如需使用活动室，可先联系红十字会管理员线下登记。
            </Notice>
          </div>
        </Panel>
      </div>
    </div>
  );
}