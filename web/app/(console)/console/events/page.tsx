'use client';

/**
 * /console/events — the rebuilt activity management workspace.
 *
 * Thin shell only: the session gate (no scope gate, §1.1), the page meta and the
 * workspace itself. `/console/workflow` is the same native handler
 * (main.js:195/197 → activity-management-entry.js), so it renders the same tree.
 *
 * Both paths are registered in CONSOLE_MIGRATED_ROUTES (`routes.ts`, main-agent owned).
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