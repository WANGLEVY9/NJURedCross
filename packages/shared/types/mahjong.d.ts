export type Mode = 'tuodao' | 'xuecan';
export type Suit = 'm' | 's' | 'p';
export type Claim = 'chi' | 'peng' | 'gang' | 'hu';
export type Move =
  | { type: 'missing'; suit: Suit }
  | { type: 'claim'; choice: Claim | 'pass'; combo?: string }
  | { type: 'draw' | 'hu'; seat: number }
  | { type: 'discard' | 'gang'; tile: string; seat: number };
export interface Player {
  seat: number;
  name: string;
  hand: string[];
  handCount: number;
  missing: Suit | '已定缺' | null;
  won: boolean;
  score: number;
  melds: { type: string; tiles: string[]; from: number }[];
}
export interface GameView {
  mode: Mode;
  modeName: string;
  phase: 'playing' | 'over';
  players: Player[];
  turn: number;
  dealer: number;
  drew: boolean;
  lastDrawn: { seat: number; tile: string } | null;
  lastDiscard: { by: number; tile: string } | null;
  pending: { kind: 'missing'; actor: number } | { kind: 'claim'; actor: number; by: number; tile: string; stage: 'hu' | 'claim' } | null;
  result: { type: 'win' | 'draw' } | null;
  log: { text: string }[];
}
export interface Game extends GameView { wall: string[]; rngState: number }
export interface River { rows: string[][]; center: { by: number; tile: string } | null }
export const PLAYER_COUNT: 4;
export const MODES: Record<Mode, {
  id: Mode; name: string; fullName: string; desc: string; note: string; tileCount: number; canChi: boolean;
}>;
interface Fan { id: string; name: string; fan: number; desc: string }
export const FAN_TUODAO: readonly Fan[];
export const FAN_XUECAN: readonly Fan[];
export function createGame(options?: { mode?: Mode; seed?: number; names?: string[] }): Game;
export function project(state: Game, seat?: number): GameView;
export function applyAction(state: Game, action: Move): { state: Game; error: string | null };
export function actorSeat(state: GameView): number;
export function aiAction(state: Game): Move | null;
export function canSelfDraw(state: GameView, seat: number): boolean;
export function gangChoices(state: GameView, seat: number): string[];
export function claimChoices(state: GameView, seat: number): Claim[];
export function claimOptions(state: GameView, seat: number): { choice: Claim; combo?: string; sequence?: string }[];
export function tingTiles(state: GameView, seat: number): string[];
export function tileLabel(tile: string): string;
export function tileSuit(tile: string): Suit | 'z';
export function createRiver(): River;
export function recordRiver(river: River, action: Move, state: Game): void;
