import type { Metadata } from 'next';
import { SignedInGate } from '@/components/auth/signed-in-gate';
import { LoginView } from './_login/login-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '活动平台登录' };

/** main.js:171 — `redirectIfSignedIn`, the same guard `/register` and `/console/login` use. */
export default function LoginPage() {
  return (
    <SignedInGate surface="portal">
      <LoginView />
    </SignedInGate>
  );
}