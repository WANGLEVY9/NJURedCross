'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { CONSOLE_ICONS, FALLBACK_ICON } from '@/components/console/icons';
import { ServicesNav } from '@/components/console/_materials/services-nav';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHead, Panel } from '@/components/ui/panel';

const DoorIcon = CONSOLE_ICONS.door ?? FALLBACK_ICON;

/**
 * `/console/materials/rooms` — requireConsoleScope('materials') (main.js:189).
 * Pure placeholder: materials-rooms.js:6-11 makes no API call at all.
 * Title / crumb are `场地借用` (materials-rooms.js:6); the empty-state copy is
 * `活动室预约功能建设中` (materials-rooms.js:10). Spec §3.6 quotes an older
 * title — the native file wins.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleMaterialsRoomsPage() {
  return (
    <ConsoleGate guard={{ scope: 'materials' }}>
      <ConsoleMeta title="场地借用" crumb="场地借用" />
      <div className="wspad mt-review">
        <ServicesNav active="venue" />
        <PageHead label="物资服务" title="场地借用" description="管理校内活动室借用与预约安排。" />
        <Panel className="mt-review-panel">
          <EmptyState
            icon={DoorIcon}
            title="活动室预约功能建设中"
            description="场地清单、可借时段与预约登记正在整理中，稍后开放。"
          />
        </Panel>
      </div>
    </ConsoleGate>
  );
}