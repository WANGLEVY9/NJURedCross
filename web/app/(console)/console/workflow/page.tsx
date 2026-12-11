'use client';

/**
 * /console/workflow — alias of /console/events.
 *
 * Both routes resolve to the same native handler (main.js:195/197 →
 * activity-management-entry.js), so they must render the same workspace and keep
 * the same URL contract. The directory width key is shared, the query is not:
 * each path carries its own `?history/?event/?draft` state.
 */
import { ConsoleGate } from '@/components/console/gate';
import { ActivityWorkspace, ActivityWorkspaceMeta } from '@/components/console/_activity/workspace';

export const dynamic = 'force-dynamic';

export default function ConsoleWorkflowPage() {
  return (
    <ConsoleGate guard="session">
      <ActivityWorkspaceMeta />
      <ActivityWorkspace />
    </ConsoleGate>
  );
}