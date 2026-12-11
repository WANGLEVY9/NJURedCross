import type { LucideIcon } from 'lucide-react';
import { ICONS } from '@njuredcross/shared/icon-paths';
import { shellIcon } from '@/components/shell/icons';

/**
 * Module-scope glyph registry for the console.
 *
 * `shellIcon(name)` already caches by name, but the compiler-era
 * `react-hooks/static-components` rule forbids *calling* a component factory
 * during render. Resolving every native glyph once at module load keeps the
 * identity stable and lets components index a plain record instead.
 *
 * Names and path data still come from the single native source
 * (`@njuredcross/shared/icon-paths` → `core/dom.js ICONS`); nothing is redrawn
 * or renamed here. Unknown names fall back to `info`, exactly like `shellIcon`.
 */
export const CONSOLE_ICONS: Readonly<Record<string, LucideIcon>> = Object.fromEntries(
  Object.keys(ICONS).map((name) => [name, shellIcon(name)]),
);

export const FALLBACK_ICON: LucideIcon = CONSOLE_ICONS.info;