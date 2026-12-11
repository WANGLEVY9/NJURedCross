import type { Metadata } from 'next';
import { OutreachView } from './_outreach/outreach-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '宣传广场' };

export default function OutreachPage() {
  return <OutreachView />;
}