import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/**
 * `/materials/inbound` — main.js:152 carries `guard: () => '/materials/return'`,
 * an unconditional redirect that runs before the handler; the registered handler
 * is materials-return.js itself (and portal/pages/materials-inbound.js is only a
 * re-export of it). Purchase and donation inbound became administrator-only, so
 * the public entry forwards to 物资归还.
 *
 * Same shape as the accepted console forwards ((console)/console/settings/page.tsx,
 * (console)/console/page.tsx, (console)/admin/page.tsx): a server component that
 * redirects and reads no session, because the destination runs its own guard.
 * No metadata title — this route never paints.
 */
export default function MaterialsInboundPage() {
  redirect('/materials/return');
}