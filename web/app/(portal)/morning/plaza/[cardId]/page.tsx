import type { Metadata } from 'next';
import { MorningCardDetailView } from '../../_components/morning-card-detail-view';

export const dynamic = 'force-dynamic';

/** Fallback title; the view writes the nickname once the card has loaded. */
export const metadata: Metadata = { title: '早安晚安名片详情' };

export default async function MorningCardPage({ params }: { params: Promise<{ cardId: string }> }) {
  const { cardId } = await params;
  return <MorningCardDetailView cardId={cardId} />;
}