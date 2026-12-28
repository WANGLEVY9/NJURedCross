import type { Metadata } from 'next';
import { SignedInGate } from '@/components/auth/signed-in-gate';
import { RegisterView } from './_register/register-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '注册账号' };

/** main.js:172 — `redirectIfSignedIn`, shared with both sign-in screens. */
export default function RegisterPage() {
  return (
    <SignedInGate surface="portal">
      <RegisterView />
    </SignedInGate>
  );
}