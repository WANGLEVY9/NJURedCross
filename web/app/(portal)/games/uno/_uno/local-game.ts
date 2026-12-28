/**
 * Local (human vs computer) state machine. Pure reducer: the AI decision is made
 * in the timer callback and handed in as data, so the reducer itself never rolls
 * dice and stays safe under StrictMode double-invocation.
 */
import {
  callUno, challengeCard, chooseColor, createGame, drawCard, nextRound, passTurn, playCard,
  type UnoColor, type UnoState, type WinCondition,
} from './engine';
import type { AiMove } from './ai';

export type LocalAction =
  | { type: 'new-game'; seed: number; winCondition: WinCondition }
  | { type: 'next-round'; seed: number }
  | { type: 'play'; cardId: string; chosenColor?: UnoColor | null }
  | { type: 'color'; color: UnoColor }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'uno' }
  | { type: 'challenge' }
  | { type: 'ai'; index: number; move: AiMove };

export function localReducer(state: UnoState | null, action: LocalAction): UnoState | null {
  switch (action.type) {
    case 'new-game':
      return createGame({ playerCount: 4, seed: action.seed, winCondition: action.winCondition });
    case 'next-round':
      return state ? nextRound(state, action.seed) : state;
    case 'play':
      return state ? playCard(state, 0, action.cardId, action.chosenColor ?? null) : state;
    case 'color':
      return state ? chooseColor(state, action.color) : state;
    case 'draw':
      return state ? drawCard(state, 0) : state;
    case 'pass':
      return state ? passTurn(state, 0) : state;
    case 'uno':
      return state ? callUno(state, 0) : state;
    case 'challenge':
      return state ? challengeCard(state, 0) : state;
    case 'ai': {
      if (!state || state.phase !== 'playing' || state.turn !== action.index) return state;
      if (state.players[action.index].isHuman) return state;
      const { move } = action;
      if (move.type === 'uno') return callUno(state, action.index);
      if (move.type === 'play' && move.cardId) return playCard(state, action.index, move.cardId, move.chosenColor ?? null);
      if (move.type === 'pass') return passTurn(state, action.index);
      return drawCard(state, action.index);
    }
    default:
      return state;
  }
}