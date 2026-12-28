/**
 * Preference storage + the pre-paint theme bootstrap.
 *
 * The storage contract is shared with the native shell so a visitor crossing
 * the strangler boundary keeps their palette, motion switch and density:
 *   localStorage['nju-rc.preferences.v1'] = { 'theme.portal': 'dawn',
 *     'motion.console': true, density: 'compact', … }
 */
import type { Surface } from '@njuredcross/shared';

export const PREF_KEY = 'nju-rc.preferences.v1';

type Prefs = Record<string, unknown>;

function readAll(): Prefs {
  if (typeof window === 'undefined') return {};
  try {
    return JSON.parse(window.localStorage.getItem(PREF_KEY) || '{}') as Prefs;
  } catch {
    return {};
  }
}

export function readPref<T>(key: string, fallback: T): T {
  const all = readAll();
  return key in all ? (all[key] as T) : fallback;
}

export function writePref(key: string, value: unknown): void {
  const all = readAll();
  all[key] = value;
  try {
    window.localStorage.setItem(PREF_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable — preferences degrade to per-session defaults */
  }
}

export const themePrefKey = (surface: Surface) => `theme.${surface}`;
export const motionPrefKey = (surface: Surface) => `motion.${surface}`;
export const DENSITY_PREF_KEY = 'density';

/**
 * Source for a nonce'd inline script rendered by the root layout. It runs
 * before first paint so a stored palette never flashes the default one, and it
 * writes only `data-*` attributes (no inline styles → CSP-safe).
 *
 * Kept as a string because it must execute ahead of the React bundle.
 */
export function themeBootstrapSource(surface: Surface, defaultTheme: string): string {
  return `(function(){try{var d=document.documentElement;var s=${JSON.stringify(surface)};
var all=JSON.parse(localStorage.getItem(${JSON.stringify(PREF_KEY)})||'{}');
var ids=${JSON.stringify(surface === 'console' ? ['porcelain', 'blueprint', 'botanic', 'atelier', 'archive'] : ['dawn', 'sail', 'garden', 'iris', 'amber'])};
var id=all['theme.'+s];if(ids.indexOf(id)<0)id=${JSON.stringify(defaultTheme)};
var motion=all['motion.'+s]!==false;
var profiles={dawn:'lift',sail:'slide',garden:'soft',iris:'glow',amber:'quiet',porcelain:'quiet',blueprint:'slide',botanic:'soft',atelier:'glow',archive:'quiet'};
d.dataset.surface=s;d.dataset.theme=id;d.dataset.themeMotion=profiles[id]||'quiet';
d.dataset.motion=motion?'full':'reduced';
d.dataset.density=s==='console'?(all.density||'compact'):'comfortable';
}catch(e){}})();`;
}