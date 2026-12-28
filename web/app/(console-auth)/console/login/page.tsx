import type { Metadata } from 'next';
import { SignedInGate } from '@/components/auth/signed-in-gate';
import { ConsoleLoginView } from '@/components/console/_auth/console-login-view';

export const dynamic = 'force-dynamic';

/** The root layout's template appends `· 南京大学红十字会`; never set document.title. */
export const metadata: Metadata = { title: '运营端登录' };

/** main.js:178 — `consolePage` + `redirectIfSignedIn`, the guard `/login` also uses. */
export default function ConsoleLoginPage() {
  return (
    <SignedInGate surface="console">
      <ConsoleLoginView />
    </SignedInGate>
  );
}