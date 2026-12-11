import type { Metadata } from 'next';
import { CommunityView } from '../community/_community/community-view';

/**
 * `/warmth` and `/community` are the same page in native (both registered side by
 * side, neither redirects). §12 Q22 keeps that: one view, two route shells, the
 * telemetry route taken from the actual pathname.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '内建广场' };

export default function WarmthPage() {
  return <CommunityView />;
}