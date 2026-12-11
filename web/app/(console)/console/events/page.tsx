'use client';

/**
 * /console/events — the rebuilt activity management workspace.
 *
 * Thin shell only: the session gate (no scope gate, §1.1), the page meta and the
 * workspace itself. `/console/workflow` is the same native handler
 * (main.js:195/197 → activity-management-entry.js), so it renders the same tree.
 *
 * This route stays out of CONSOLE_MIGRATED_ROUTES until every slice is accepted;
 * `routes.ts` is main-agent owned.
 */
import { ConsoleGate } from '@/components/console/gate';
import { ActivityWorkspace, ActivityWorkspaceMeta } from '@/components/console/_activity/workspace';

export const dynamic = 'force-dynamic';

export default function ConsoleEventsPage() {
  return (
    <ConsoleGate guard="session">
      <ActivityWorkspaceMeta />
      <ActivityWorkspace />
    </ConsoleGate>
  );
}