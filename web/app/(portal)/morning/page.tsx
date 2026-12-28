import type { Metadata } from 'next';
import { MorningSignupView } from './_components/morning-signup-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: '早安晚安报名' };

export default function MorningPage() {
  return <MorningSignupView />;
}