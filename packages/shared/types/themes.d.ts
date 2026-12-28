export type Surface = 'portal' | 'console';
export type ThemeMotion = 'lift' | 'slide' | 'soft' | 'glow' | 'quiet';

export interface Theme {
  id: string;
  name: string;
  description: string;
  color: string;
  background: string;
  motion: ThemeMotion;
}

export declare const THEMES: Readonly<Record<Surface, readonly Theme[]>>;
export declare const SURFACES: readonly Surface[];
export declare const THEME_IDS: Readonly<Record<Surface, readonly string[]>>;
export declare const DEFAULT_THEME: Readonly<Record<Surface, string>>;
export declare const THEME_MOTIONS: readonly ThemeMotion[];

export declare function resolveTheme(surface: Surface | string, id: string | null | undefined): Theme;
export declare function isThemeId(surface: Surface | string, id: string): boolean;