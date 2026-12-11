import { redirect } from 'next/navigation';

/**
 * `/console` is an alias, not a page: native main.js:127-130 sends it straight
 * to `/console/overview` before any guard runs. Unconditional, no session read.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleIndexPage() {
  redirect('/console/overview');
}