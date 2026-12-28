import {
  applyAction, createGame, createRiver, recordRiver,
  type Game, type Mode, type Move, type River, type GameView,
} from '@njuredcross/shared/mahjong';

export interface Room {
  roomId: string;
  mode: Mode;
  modeName: string;
  seat: number;
  seats: { name: string; connected: boolean; isHost: boolean }[];
  canStart: boolean;
  canRematch?: boolean;
  messages: { name: string; text: string }[];
  revision: number;
  state?: GameView;
  river?: string[][];
}

export interface Practice { state: Game; river: River; error?: string }
export type Change =
  | { start: Mode; name: string; seed: number }
  | { previous: Game; move: Move }
  | { end: true };

// The native engine updates its argument. Clone the accepted position so React
// can replay a reducer in Strict Mode without dealing or charging twice.
export function practice(current: Practice | null, change: Change): Practice | null {
  if ('end' in change) return null;
  if ('start' in change) {
    const state = createGame({ mode: change.start, names: [change.name], seed: change.seed });
    return { state, river: createRiver() };
  }
  if (!current || current.state !== change.previous) return current;
  const { state, river } = structuredClone(current);
  const result = applyAction(state, change.move);
  if (result.error) return { ...current, error: result.error };
  recordRiver(river, change.move, state);
  return { state, river };
}
