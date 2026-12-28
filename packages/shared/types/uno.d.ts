/** Type declarations for the native modules re-exported by src/uno.js. */
export type UnoColor = 'r' | 'g' | 'b' | 'y';
export type UnoKind = 'number' | 'draw2' | 'reverse' | 'skip' | 'wild' | 'wild4';
export type WinCondition = 'first' | 'elimination';
export type UnoProfile = 'legacy' | 'duel';
export type UnoPhase = 'playing' | 'choosing' | 'over';

export interface UnoCard {
  id: string;
  color: UnoColor | null;
  kind: UnoKind;
  value: number | null;
  image: string;
}

export interface UnoPlayer {
  id: string;
  name: string;
  isHuman: boolean;
  hand: UnoCard[];
  saidUno: boolean;
  finished: boolean;
}

export interface PendingChallenge {
  by: number;
  target: number;
  color: UnoColor | null;
  colorBefore: UnoColor | null;
  /** Absent on old saves. Captured before any missed-UNO penalty. */
  hadColorBefore?: boolean;
}

export interface UnoState {
  players: UnoPlayer[];
  drawPile: UnoCard[];
  discardPile: UnoCard[];
  currentColor: UnoColor | null;
  direction: number;
  turn: number;
  pendingDraw: number;
  pendingDrawKind: 'draw2' | 'wild4' | null;
  phase: UnoPhase;
  winner: number | null;
  loser: number | null;
  finishedOrder: number[];
  winCondition: WinCondition;
  profile?: UnoProfile;
  pendingCardId: string | null;
  pendingChallenge: PendingChallenge | null;
  drewCard: string | null;
  rngState: number;
  scores: number[];
  round: number;
  log: string[];
  flash: string;
}

export interface CreateGameOptions {
  playerCount?: number;
  seed?: number;
  cardsPerPlayer?: number;
  winCondition?: WinCondition;
  profile?: UnoProfile;
}

export interface RankingSource {
  players?: unknown[];
  seats?: unknown[];
  finishedOrder?: number[];
  winCondition?: WinCondition;
  loser?: number | null;
  winner?: number | null;
  scores?: number[];
}

export declare const COLORS: UnoColor[];
export declare const COLOR_LABELS: Record<UnoColor, string>;
export declare const COLOR_NAMES: Record<UnoColor, string>;
export declare const KIND_LABELS: Record<UnoKind, string>;

export declare function cardImage(card: UnoCard): string;
export declare function describeCard(card: UnoCard | null | undefined): string;
export declare function createDeck(): UnoCard[];
export declare function topCard(state: UnoState): UnoCard | null;
export declare function createGame(options?: CreateGameOptions): UnoState;
export declare function scoreHand(hand: UnoCard[]): number;
export declare function hasCurrentColorCard(hand: UnoCard[], color: UnoColor | null): boolean;
export declare function canPlay(card: UnoCard | null | undefined, state: UnoState): boolean;
export declare function legalMoves(state: UnoState, playerIndex?: number): string[];
export declare function canChallenge(state: UnoState, playerIndex?: number): boolean;
export declare function challengeCost(state: UnoState): number;
export declare function challengeCard(state: UnoState, challengerIndex: number): UnoState;
export declare function callUno(state: UnoState, playerIndex: number): UnoState;
export declare function playCard(state: UnoState, playerIndex: number, cardId: string, chosenColor?: UnoColor | null): UnoState;
export declare function chooseColor(state: UnoState, color: UnoColor): UnoState;
export declare function drawCard(state: UnoState, playerIndex: number): UnoState;
export declare function passTurn(state: UnoState, playerIndex: number): UnoState;
export declare function nextRound(state: UnoState, seed?: number): UnoState;
export declare function rankingOf(state: RankingSource): number[];
export declare function statusText(state: UnoState): string;

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface AiMove {
  type: 'play' | 'draw' | 'pass' | 'uno' | 'challenge';
  cardId?: string;
  chosenColor?: UnoColor | null;
}

export declare function bestColor(hand: UnoCard[]): UnoColor;
export declare function chooseAiMove(state: UnoState, playerIndex?: number, difficulty?: Difficulty): AiMove;

export type HandSort = 'default' | 'color' | 'value';
export declare const HAND_SORTS: { key: HandSort; label: string }[];
export declare const COLOR_ORDER: Record<string, number>;
export declare const WILD_COLOR_ORDER: 4;
export declare const KIND_ORDER: Record<UnoKind, number>;
export declare function sortHand(cards: UnoCard[] | null | undefined, mode: HandSort): UnoCard[];
