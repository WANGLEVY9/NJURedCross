import type { Metadata } from 'next';
import { VerifyEmailView } from './_verify-email/verify-email-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '邮箱验证' };

/** main.js:173 registers this path without a guard: the code is the proof. */
export default function VerifyEmailPage() {
  return <VerifyEmailView />;
}