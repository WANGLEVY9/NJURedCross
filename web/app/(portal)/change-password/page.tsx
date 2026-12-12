import type { Metadata } from 'next';
import { PortalGate } from '@/components/portal/gate';
import { ChangePasswordView } from './_change-password/change-password-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '修改密码' };

/**
 * `/change-password` — requirePortalSession (main.js:165), so the existing
 * PortalGate owns the signed-out redirect to `/login?next=…`. The view itself
 * only mounts once a session is confirmed.
 */
export default function ChangePasswordPage() {
  return (
    <PortalGate>
      <ChangePasswordView />
    </PortalGate>
  );
}