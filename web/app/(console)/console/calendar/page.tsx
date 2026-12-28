'use client';

import { ConsoleGate } from '@/components/console/gate';
import { ConsoleMeta } from '@/components/console/chrome';
import { ActivityCalendarBoard } from '@/components/console/_activity/activity-calendar-board';

/**
 * `/console/calendar` — **session** guard, not scope.
 *
 * The navigation rail marks this entry `scope: 'events'`, but that only controls
 * whether the link is listed; native main.js routes the page through
 * `requireConsoleSession`, so anyone with console access may read the calendar
 * (the server still filters the projection to the caller's permission range).
 */
export const dynamic = 'force-dynamic';

export default function ConsoleCalendarPage() {
  return (
    <ConsoleGate guard="session">
      <ConsoleMeta title="活动日历" crumb="活动日历" />
      <div className="wspad wspad--wide">
        <ActivityCalendarBoard />
      </div>
    </ConsoleGate>
  );
}