import type { ReactNode } from 'react';
import '../styles/console.css';
import '@/components/shell/shell.css';
import '../styles/console-campus.css';

/**
 * Chrome-free console surface. Native `console/shell.js:741-751` hides `.console`
 * and swaps the page into the sibling `.console-gate` slot when a page returns
 * `chrome:false`; `/console/login` is the only route that does (pages/login.js:156).
 *
 * A separate route group rather than a branch inside ConsoleShell: the shell's
 * chrome effects (todos, connection health, notifications) all assume a signed-in
 * operator, and native skips them here — `endNavigation` returns before
 * `loadChromeData` (:754-757). Mounting the shell and hiding it would still fire
 * them against an anonymous session.
 *
 * The root layout already supplies ThemeProvider and OverlayHost. The proxy keys
 * the surface off the path (`proxy.ts:68`), so this group still gets the console
 * themes and density. `.console-root` is kept for the viewport-height contract in
 * `console.css:10`; `.console-gate` is the full-bleed scroll container native gives
 * the gate.
 *
 * shell.css is imported here because neither shell mounts, yet the gate still
 * uses its shared primitives: `.shell-container` for the inline gutters the
 * portal outlet would otherwise provide (`.auth-page` carries none of its own),
 * `.spacer` for the header row, and `.ico`/`.ico--sm` for the back link and fact
 * icons. Without it those four classes have no rules anywhere in the app.
 */
export const dynamic = 'force-dynamic';

export default function ConsoleAuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="console-root">
      <div className="console-gate">
        <div className="shell-container">{children}</div>
      </div>
    </div>
  );
}
