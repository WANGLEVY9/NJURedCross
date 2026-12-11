import { redirect } from 'next/navigation';

/**
 * Legacy `/admin` entry — native main.js:180 guards it straight to
 * `/console/overview`. `/console/admin` (管理员中心) is a different route.
 */
export const dynamic = 'force-dynamic';

export default function AdminIndexPage() {
  redirect('/console/overview');
}