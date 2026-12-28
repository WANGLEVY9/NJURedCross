import { redirect } from 'next/navigation';

/**
 * `/console/settings` is not a page: native main.js:204 forwards it to the
 * administrator centre's status view. Server-side, unconditional, no session
 * read — the destination runs its own guard.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleSettingsPage() {
  redirect('/console/admin?view=status');
}