import type { Metadata } from 'next';
import { MorningPlazaView } from '../_components/morning-plaza-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '早安晚安广场' };

export default function MorningPlazaPage() {
  return <MorningPlazaView />;
}