/**
 * themes — the five switchable palettes per surface, as pure data.
 *
 * THEMES / resolveTheme are re-exported from the native registry
 * (`public/app/core/themes.js`). That module is DOM-free at load time (its
 * `prefs` helpers only touch localStorage when called), so it is safe to import
 * from Node tests and from Next server components. The DOM-bound helpers
 * (applyTheme/selectTheme/currentTheme) are deliberately NOT re-exported; the
 * React equivalent lives in `web/lib/themes.tsx`.
 *
 * Palette *values* live in CSS (`web/app/styles/themes.css`) keyed by the same ids.
 */
import { THEMES, resolveTheme } from '../../../public/app/core/themes.js';

export { THEMES, resolveTheme };

export const SURFACES = Object.freeze(['portal', 'console']);

export const THEME_IDS = Object.freeze({
  portal: Object.freeze(THEMES.portal.map((theme) => theme.id)),
  console: Object.freeze(THEMES.console.map((theme) => theme.id)),
});

/** Default palette per surface, matching the native picker's first entry. */
export const DEFAULT_THEME = Object.freeze({ portal: 'dawn', console: 'porcelain' });

export function isThemeId(surface, id) {
  return (THEME_IDS[surface] || THEME_IDS.portal).includes(id);
}

/** Motion profile ids used by `data-theme-motion` (lift/slide/soft/glow/quiet). */
export const THEME_MOTIONS = Object.freeze(['lift', 'slide', 'soft', 'glow', 'quiet']);