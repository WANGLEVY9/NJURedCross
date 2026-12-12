/** Lightweight computer opponent — port of public/app/games/uno/ai.js. */
import { COLORS, canPlay, legalMoves, type UnoCard, type UnoColor, type UnoState } from './engine';

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface AiMove {
  type: 'play' | 'draw' | 'pass' | 'uno';
  cardId?: string;
  chosenColor?: UnoColor | null;
}

/** The colour held most often, so a wild turns into the AI's strongest suit. */
export function bestColor(hand: UnoCard[]): UnoColor {
  const tally: Record<UnoColor, number> = { r: 0, g: 0, b: 0, y: 0 };
  for (const card of hand) if (card.color) tally[card.color] += 1;
  return COLORS.reduce((best, color) => (tally[color] > tally[best] ? color : best), COLORS[0]);
}

function weight(card: UnoCard, state: UnoState): number {
  const sameColor = card.color === state.currentColor;
  // Wilds stay legal at all times; the AI still saves them for last to keep the
  // colour-switch initiative. Preference only, never a restriction.
  if (card.kind === 'wild4') return 1;
  if (card.kind === 'wild') return 2;
  if (card.kind === 'number') return 20 + (card.value ?? 0) + (sameColor ? 15 : 0);
  return 30 + (sameColor ? 10 : 0);
}

export function chooseAiMove(state: UnoState, playerIndex = state.turn, difficulty: Difficulty = 'normal'): AiMove {
  const me = state.players[playerIndex];
  if (state.phase === 'playing' && me && me.hand.length === 2 && !me.saidUno) {
    if (difficulty !== 'easy' || Math.random() < 0.6) return { type: 'uno' };
  }
  if (state.drewCard) {
    const drawn = state.players[playerIndex].hand.find((card) => card.id === state.drewCard);
    if (drawn && canPlay(drawn, state)) {
      const wild = drawn.kind === 'wild' || drawn.kind === 'wild4';
      return {
        type: 'play',
        cardId: drawn.id,
        chosenColor: wild ? pickColor(state, playerIndex, difficulty, drawn) : null,
      };
    }
    return { type: 'pass' };
  }

  const ids = legalMoves(state, playerIndex);
  if (!ids.length) return { type: 'draw' };
  const hand = state.players[playerIndex].hand;

  // The AI normally eats the penalty; it only stacks a +2 back on a single +2, half the time.
  if (state.pendingDraw > 0) {
    const stack2 = ids.find((id) => hand.find((card) => card.id === id)?.kind === 'draw2');
    if (stack2 && state.pendingDraw <= 2 && Math.random() < 0.5) {
      return { type: 'play', cardId: stack2, chosenColor: null };
    }
    return { type: 'draw' };
  }

  const cards = ids.map((id) => hand.find((card) => card.id === id)).filter(Boolean) as UnoCard[];

  if (difficulty === 'easy') {
    const pick = cards[Math.floor(Math.random() * cards.length)];
    const wild = pick.kind === 'wild' || pick.kind === 'wild4';
    return { type: 'play', cardId: pick.id, chosenColor: wild ? pickColor(state, playerIndex, difficulty, pick) : null };
  }

  // An opponent on one card is a threat: hold them back with an action card.
  const threat = state.players.some((p, i) => i !== playerIndex && !p.finished && p.hand.length === 1);
  const defensive = new Set(['draw2', 'skip', 'reverse', 'wild4']);
  const boost = difficulty === 'hard' ? 1000 : 200;
  const scored = cards.map((card) => {
    let w = weight(card, state);
    if (threat && defensive.has(card.kind)) w += boost;
    return { card, w };
  });
  scored.sort((a, b) => b.w - a.w);
  const card = scored[0].card;
  const wild = card.kind === 'wild' || card.kind === 'wild4';
  return {
    type: 'play',
    cardId: card.id,
    chosenColor: wild ? pickColor(state, playerIndex, difficulty, card) : null,
  };
}

/** Hard mode picks the colour the next opponent holds least; otherwise own majority. */
function pickColor(state: UnoState, playerIndex: number, difficulty: Difficulty, playedCard: UnoCard): UnoColor {
  if (difficulty === 'hard') {
    const next = nextOpponentIndex(state, playerIndex);
    if (next >= 0) {
      const opp = state.players[next].hand.filter((c) => c.color);
      const oppTally: Record<UnoColor, number> = { r: 0, g: 0, b: 0, y: 0 };
      for (const c of opp) oppTally[c.color as UnoColor] += 1;
      const ownTally: Record<UnoColor, number> = { r: 0, g: 0, b: 0, y: 0 };
      for (const c of state.players[playerIndex].hand) if (c.color) ownTally[c.color] += 1;
      let best: UnoColor = COLORS[0];
      let bestScore = Infinity;
      for (const c of COLORS) {
        const score = oppTally[c] * 2 - ownTally[c];
        if (score < bestScore) { bestScore = score; best = c; }
      }
      return best;
    }
  }
  return bestColor(state.players[playerIndex].hand.filter((item) => item.id !== playedCard.id));
}

function nextOpponentIndex(state: UnoState, playerIndex: number): number {
  const count = state.players.length;
  for (let step = 1; step <= count; step += 1) {
    const i = ((playerIndex + state.direction * step) % count + count) % count;
    if (!state.players[i].finished && i !== playerIndex) return i;
  }
  return -1;
}