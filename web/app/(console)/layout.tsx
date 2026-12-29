import type { ReactNode } from 'react';
import { ConsoleShell } from '@/components/console/console-shell';
import './console.css';

/**
 * Console surface layout. The root layout already provides `ThemeProvider`
 * (surface comes from the proxy's `x-surface` header) and `OverlayHost`, so this
 * file only mounts the shell. Every console page renders inside `.wsmain`.
 *
 * Session/scope gating belongs to the page (`ConsoleGate`), not to the layout:
 * native resolves guards per route (main.js:127-205) and different modules need
 * different scopes.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return <ConsoleShell>{children}</ConsoleShell>;
}