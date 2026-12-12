import type { Metadata } from 'next';
import { ResetPasswordView } from './_reset-password/reset-password-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '找回密码' };

/** main.js:174 registers this path without a guard: recovery must work signed out. */
export default function ResetPasswordPage() {
  return <ResetPasswordView />;
}