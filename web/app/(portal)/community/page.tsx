import type { Metadata } from 'next';
import { CommunityView } from './_community/community-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '内建广场' };

export default function CommunityPage() {
  return <CommunityView />;
}