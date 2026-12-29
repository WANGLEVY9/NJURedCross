import type { ReactNode } from 'react';
import { PortalShell } from '@/components/shell/portal-shell';
import './postcards.css';
import './spotlight.css';

/** A per-request CSP nonce requires a per-request render. */
export const dynamic = 'force-dynamic';

export default function PortalLayout({ children }: { children: ReactNode }) {
  return <PortalShell>{children}</PortalShell>;
}
