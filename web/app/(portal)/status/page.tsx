import type { Metadata } from 'next';
import { StatusView } from './_status/status-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '我的状态' };

/**
 * `/status` is in main.js's `publicFirstPaint` and registered without a guard.
 * It is a registration-lookup page (status.js), not a health/status page: the
 * signed-out face is `loginRequiredPanel` inside the page, so no `PortalGate`
 * here. The header SSRs immediately; the form/result region waits on the
 * session check, exactly as the soft gate does elsewhere.
 */
export default function StatusPage() {
  return <StatusView />;
}