import type { Metadata } from 'next';
import { WorkflowEventsView } from './_workflow-events/workflow-events-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '活动报名与献血车排班' };

export default function WorkflowEventsPage() {
  return <WorkflowEventsView />;
}