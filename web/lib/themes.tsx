'use client';

/**
 * Theme / motion / density provider — the React counterpart of
 * `public/app/core/themes.js` + the shell's density switch.
 *
 * Contract preserved:
 *  - five palettes per surface, ids and motion profiles identical to the native
 *    registry (re-exported from @njuredcross/shared, single source of truth);
 *  - `data-surface`, `data-theme`, `data-theme-motion`, `data-motion`,
 *    `data-density` on <html>, plus `<meta name="theme-color">`;
 *  - the same localStorage keys, so preferences survive the strangler boundary;
 *  - switching motion off finishes (or cancels) every running animation.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DEFAULT_THEME, THEMES, resolveTheme, type Surface, type Theme } from '@njuredcross/shared';
import { DENSITY_PREF_KEY, motionPrefKey, readPref, themePrefKey, writePref } from './preferences';

export type Density = 'comfortable' | 'compact';

export interface ThemeContextValue {
  surface: Surface;
  theme: Theme;
  themes: readonly Theme[];
  motionEnabled: boolean;
  density: Density;
  selectTheme: (id: string) => Theme;
  setMotionEnabled: (enabled: boolean) => void;
  setDensity: (density: Density) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ surface = 'portal', children }: { surface?: Surface; children: ReactNode }) {
  const [themeId, setThemeId] = useState<string>(DEFAULT_THEME[surface]);
  const [motionEnabled, setMotion] = useState(true);
  const [density, setDensityState] = useState<Density>(surface === 'console' ? 'compact' : 'comfortable');
  const [ready, setReady] = useState(false);

  // Stored preferences are read after mount: the server render and the first
  // client render agree (no hydration mismatch), and the nonce'd bootstrap
  // script in the layout has already painted the stored palette.
  useEffect(() => {
    setThemeId(resolveTheme(surface, readPref<string | null>(themePrefKey(surface), null)).id);
    setMotion(readPref<boolean>(motionPrefKey(surface), true) !== false);
    setDensityState(surface === 'console' ? readPref<Density>(DENSITY_PREF_KEY, 'compact') : 'comfortable');
    setReady(true);
  }, [surface]);

  const theme = useMemo(() => resolveTheme(surface, themeId), [surface, themeId]);

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    root.dataset.surface = surface;
    root.dataset.theme = theme.id;
    root.dataset.themeMotion = theme.motion;
    root.dataset.motion = motionEnabled ? 'full' : 'reduced';
    root.dataset.density = density;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.background);
  }, [ready, surface, theme, motionEnabled, density]);

  const selectTheme = useCallback(
    (id: string) => {
      const next = resolveTheme(surface, id);
      setThemeId(next.id);
      writePref(themePrefKey(surface), next.id);
      return next;
    },
    [surface],
  );

  const setMotionEnabled = useCallback(
    (enabled: boolean) => {
      setMotion(enabled);
      writePref(motionPrefKey(surface), enabled);
      if (!enabled) {
        for (const animation of document.getAnimations?.() ?? []) {
          try {
            animation.finish();
          } catch {
            animation.cancel();
          }
        }
      }
    },
    [surface],
  );

  const setDensity = useCallback((next: Density) => {
    setDensityState(next);
    writePref(DENSITY_PREF_KEY, next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ surface, theme, themes: THEMES[surface], motionEnabled, density, selectTheme, setMotionEnabled, setDensity }),
    [surface, theme, motionEnabled, density, selectTheme, setMotionEnabled, setDensity],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme() must be used inside <ThemeProvider>.');
  return context;
}