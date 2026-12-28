import type { Metadata } from 'next';
import { TasksView } from './_tasks/tasks-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '任务申领' };

/**
 * `/tasks` is public — main.js registers it without a guard. The signed-out face
 * is a panel inside the page, not a redirect, so no `PortalGate` here.
 */
export default function TasksPage() {
  return <TasksView />;
}