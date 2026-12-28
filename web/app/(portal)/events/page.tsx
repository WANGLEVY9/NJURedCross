import type { Metadata } from 'next';
import { EventsView } from './_events/events-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '活动广场' };

export default function EventsPage() {
  return <EventsView />;
}