export type GameMode = 'all' | 'solo' | 'table' | 'online';
export interface PlazaGame {
  readonly id: 'uno' | 'boai' | 'mahjong' | 'avalon' | 'climate';
  readonly title: string;
  readonly subtitle: string;
  readonly kind: string;
  readonly seats: string;
  readonly modes: readonly Exclude<GameMode, 'all'>[];
  readonly href: string;
  readonly summary: string;
  readonly tips: readonly string[];
  readonly note: string;
  readonly keywords: readonly string[];
}
export declare const PLAZA_GAMES: readonly PlazaGame[];
export declare const GAME_MODES: readonly (readonly [GameMode, string])[];
export type GameArt = 'campus' | 'gege' | 'city' | 'volunteers' | 'pavilion' | 'tiles' | 'window' | 'knight' | 'shield' | 'storm' | 'observer';
export declare const GAME_SCENES: Readonly<Record<PlazaGame['id'], readonly [GameArt, GameArt]>>;
export declare function gamesForMode(mode: GameMode): PlazaGame[];
