import type { Metadata } from 'next';
import { MorningFeedbackView } from '../_components/morning-feedback-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '邀约反馈' };

export default function MorningInviteFeedbackPage() {
  return <MorningFeedbackView />;
}