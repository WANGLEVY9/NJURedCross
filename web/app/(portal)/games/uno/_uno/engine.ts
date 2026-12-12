/**
 * UNO rules engine — port of public/app/games/uno/engine.js.
 * Pure: no DOM, no browser API, every action is state -> state.
 * Randomness lives in state.rngState so a seed reproduces a whole game.
 */

export type UnoColor = 'r' | 'g' | 'b' | 'y';
export type UnoKind = 'number' | 'draw2' | 'reverse' | 'skip' | 'wild' | 'wild4';
export type WinCondition = 'first' | 'elimination';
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
  pendingCardId: string | null;
  pendingChallenge: PendingChallenge | null;
  drewCard: string | null;
  rngState: number;
  scores: number[];
  round: number;
  log: string[];
  flash: string;
}

export const COLORS: UnoColor[] = ['r', 'g', 'b', 'y'];
export const COLOR_LABELS: Record<UnoColor, string> = { r: '红', g: '绿', b: '蓝', y: '黄' };
export const COLOR_NAMES: Record<UnoColor, string> = { r: '红桃', g: '绿叶', b: '蓝海', y: '暖阳' };
export const KIND_LABELS: Record<UnoKind, string> = {
  number: '', draw2: '加二', reverse: '反转', skip: '禁止', wild: '变色', wild4: '加四',
};

export function cardImage(card: UnoCard): string {
  return `/assets/uno/${card.image}`;
}

export function describeCard(card: UnoCard | null | undefined): string {
  if (!card) return '空';
  const color = card.color ? COLOR_LABELS[card.color] : '';
  if (card.kind === 'number') return `${color} ${card.value}`;
  return card.color ? `${color} ${KIND_LABELS[card.kind]}` : KIND_LABELS[card.kind];
}

/** Standard 108 cards: one 0 and two 1-9 per colour, two of each action, four of each wild. */
export function createDeck(): UnoCard[] {
  const cards: UnoCard[] = [];
  let serial = 0;
  const add = (color: UnoColor | null, kind: UnoKind, value: number | null, image: string, count: number) => {
    for (let i = 0; i < count; i += 1) {
      serial += 1;
      cards.push({ id: `c${serial}`, color, kind, value, image });
    }
  };
  for (const color of COLORS) {
    add(color, 'number', 0, `${color}0.webp`, 1);
    for (let value = 1; value <= 9; value += 1) add(color, 'number', value, `${color}${value}.webp`, 2);
    add(color, 'draw2', null, `d2-${color}.webp`, 2);
    add(color, 'reverse', null, `rv-${color}.webp`, 2);
    add(color, 'skip', null, `sk-${color}.webp`, 2);
  }
  add(null, 'wild', null, 'wild.webp', 4);
  add(null, 'wild4', null, 'wild4.webp', 4);
  return cards;
}

/** mulberry32; the draw advances state.rngState so the same seed replays. */
function random(state: UnoState): number {
  const t = (state.rngState + 0x6D2B79F5) >>> 0;
  state.rngState = t;
  let r = t;
  r = Math.imul(r ^ (r >>> 15), r | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
}

function shuffled(state: UnoState, cards: UnoCard[]): UnoCard[] {
  const out = cards.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random(state) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const clone = (state: UnoState): UnoState => structuredClone(state);

function reject(state: UnoState, message: string): UnoState {
  const next = clone(state);
  next.flash = message;
  return next;
}

function say(state: UnoState, message: string): UnoState {
  const next = state;
  next.log = [...next.log.slice(-11), message];
  return next;
}

export function topCard(state: UnoState): UnoCard | null {
  return state.discardPile[state.discardPile.length - 1] || null;
}

/** Next seat, skipping players who already went out (elimination). */
function nextTurn(state: UnoState, steps = 1): number {
  const count = state.players.length;
  if (count === 0) return state.turn;
  let index = state.turn;
  for (let step = 0; step < steps; step += 1) {
    let guard = 0;
    do {
      index = ((index + state.direction) % count + count) % count;
      guard += 1;
    } while (state.players[index].finished && guard <= count);
  }
  return index;
}

/** Reverse counts as a skip once only two players are still at the table. */
function cardStep(card: UnoCard, activeCount: number): number {
  switch (card.kind) {
    case 'skip': return 2;
    case 'reverse': return activeCount <= 2 ? 2 : 1;
    default: return 1;
  }
}

/** Reshuffle the discard pile (minus its top) back into the draw pile when empty. */
function takeCards(state: UnoState, count: number): UnoCard[] {
  const taken: UnoCard[] = [];
  while (taken.length < count) {
    if (!state.drawPile.length) {
      if (state.discardPile.length <= 1) break;
      const top = state.discardPile.pop() as UnoCard;
      state.drawPile = shuffled(state, state.discardPile);
      state.discardPile = [top];
      say(state, '弃牌堆已洗回牌堆');
    }
    taken.push(state.drawPile.pop() as UnoCard);
  }
  return taken;
}

export interface CreateGameOptions {
  playerCount?: number;
  seed?: number;
  cardsPerPlayer?: number;
  winCondition?: WinCondition;
}

/** The opening flip is always a coloured card; its action effect is not resolved. */
export function createGame({ playerCount = 4, seed = 0, cardsPerPlayer = 7, winCondition = 'first' }: CreateGameOptions = {}): UnoState {
  const names = ['你', '小南', '苏荷', '格格'];
  const state: UnoState = {
    players: Array.from({ length: playerCount }, (_, index) => ({
      id: `p${index}`,
      name: names[index] || `玩家 ${index + 1}`,
      isHuman: index === 0,
      hand: [],
      saidUno: false,
      finished: false,
    })),
    drawPile: [],
    discardPile: [],
    currentColor: null,
    direction: 1,
    turn: 0,
    pendingDraw: 0,
    pendingDrawKind: null,
    phase: 'playing',
    winner: null,
    loser: null,
    finishedOrder: [],
    winCondition,
    pendingCardId: null,
    pendingChallenge: null,
    drewCard: null,
    rngState: seed >>> 0,
    scores: Array.from({ length: playerCount }, () => 0),
    round: 1,
    log: [],
    flash: '',
  };

  state.drawPile = shuffled(state, createDeck());
  for (let round = 0; round < cardsPerPlayer; round += 1) {
    for (const player of state.players) player.hand.push(state.drawPile.pop() as UnoCard);
  }

  let firstIndex = state.drawPile.length - 1;
  while (firstIndex >= 0 && !state.drawPile[firstIndex].color) firstIndex -= 1;
  if (firstIndex < 0) firstIndex = state.drawPile.length - 1;
  const [first] = state.drawPile.splice(firstIndex, 1);
  state.discardPile.push(first);
  state.currentColor = first.color;
  say(state, `第 ${state.round} 局开始，起始牌：${describeCard(first)}`);
  return state;
}

export function scoreHand(hand: UnoCard[]): number {
  return hand.reduce((total, card) => {
    if (card.kind === 'number') return total + (card.value ?? 0);
    if (card.kind === 'wild' || card.kind === 'wild4') return total + 50;
    return total + 20;
  }, 0);
}

export function hasCurrentColorCard(hand: UnoCard[], color: UnoColor | null): boolean {
  if (!color) return false;
  return hand.some((card) => card.color === color);
}

/**
 * Wilds are always playable. Otherwise: after a voluntary draw only that card
 * may be played; under a penalty only the matching stack kind (+2 on +2, +4 on +4).
 */
export function canPlay(card: UnoCard | null | undefined, state: UnoState): boolean {
  if (!card || state.phase !== 'playing') return false;
  if (card.kind === 'wild' || card.kind === 'wild4') return true;
  if (state.drewCard && card.id !== state.drewCard) return false;
  if (state.pendingDraw > 0) {
    return card.kind === 'draw2' && state.pendingDrawKind !== 'wild4';
  }
  if (!state.currentColor) return true;
  const top = topCard(state);
  if (card.color === state.currentColor) return true;
  if (!top) return false;
  if (card.kind === 'number' && top.kind === 'number' && card.value === top.value) return true;
  if (card.kind !== 'number' && top.kind === card.kind) return true;
  return false;
}

export function legalMoves(state: UnoState, playerIndex = state.turn): string[] {
  if (state.phase !== 'playing' || state.turn !== playerIndex) return [];
  return state.players[playerIndex].hand.filter((card) => canPlay(card, state)).map((card) => card.id);
}

export function canChallenge(state: UnoState, playerIndex = state.turn): boolean {
  return Boolean(state.phase === 'playing'
    && state.pendingChallenge
    && state.pendingChallenge.target === playerIndex
    && state.turn === playerIndex);
}

/**
 * Challenge the last +4: judged against the colour that was current *before* the
 * play. Successful challenger makes the player eat the whole stack; a failed
 * challenge costs the challenger 6 cards and advances the turn.
 */
export function challengeCard(state: UnoState, challengerIndex: number): UnoState {
  if (state.phase !== 'playing' || !state.pendingChallenge) return reject(state, '现在不能质疑');
  if (state.pendingChallenge.target !== challengerIndex) return reject(state, '现在不是你能质疑的时机');
  if (state.turn !== challengerIndex) return reject(state, '现在还没轮到你');
  const next = clone(state);
  const pc = next.pendingChallenge as PendingChallenge;
  const cheater = next.players[pc.by];
  const checkColor = pc.colorBefore ?? pc.color;
  const hadColor = cheater.hand.some((card) => card.color === checkColor);
  next.pendingChallenge = null;
  if (hadColor) {
    const amount = next.pendingDraw > 0 ? next.pendingDraw : 4;
    const drawn = takeCards(next, amount);
    cheater.hand.push(...drawn);
    next.pendingDraw = 0;
    next.pendingDrawKind = null;
    next.flash = `${cheater.name} 被质疑成功，自己罚抽 ${drawn.length} 张`;
    say(next, `${cheater.name} 被质疑：手里有${pc.color ? COLOR_LABELS[pc.color] : ''}色牌，罚抽 ${drawn.length} 张`);
  } else {
    const drawn = takeCards(next, 6);
    next.players[challengerIndex].hand.push(...drawn);
    next.pendingDraw = 0;
    next.pendingDrawKind = null;
    next.turn = nextTurn(next);
    next.flash = `质疑不成立，你罚抽 ${drawn.length} 张`;
    say(next, `${next.players[challengerIndex].name} 质疑失败，罚抽 ${drawn.length} 张`);
  }
  return next;
}

export function callUno(state: UnoState, playerIndex: number): UnoState {
  if (state.phase !== 'playing' && state.phase !== 'choosing') return reject(state, '现在不能喊 UNO');
  if (state.turn !== playerIndex) return reject(state, '现在还没轮到你');
  const player = state.players[playerIndex];
  if (!player || player.hand.length < 1 || player.hand.length > 2) {
    return reject(state, '手里剩两张牌时才需要喊 UNO');
  }
  if (player.saidUno) return reject(state, '已经喊过 UNO 了');
  const next = clone(state);
  next.players[playerIndex].saidUno = true;
  next.flash = `${player.name}：UNO！`;
  say(next, `${player.name} 喊了 UNO！`);
  return next;
}

function commitPlay(next: UnoState, playerIndex: number, card: UnoCard, chosenColor: UnoColor | null): UnoState {
  const colorBefore = next.currentColor;
  next.drewCard = null;
  const player = next.players[playerIndex];
  player.hand = player.hand.filter((item) => item.id !== card.id);
  next.discardPile.push(card);
  next.currentColor = chosenColor || card.color;
  next.pendingCardId = null;
  next.phase = 'playing';
  next.flash = '';
  say(next, `${player.name} 打出 ${describeCard(card)}${chosenColor ? `（指定${COLOR_LABELS[chosenColor]}）` : ''}`);

  const wentOut = player.hand.length === 0;
  if (wentOut) {
    const points = next.players.reduce((sum, other, index) => (
      index === playerIndex ? sum : sum + scoreHand(other.hand)), 0);
    next.scores[playerIndex] += points;
    next.players[playerIndex].finished = true;
    next.finishedOrder = [...next.finishedOrder, playerIndex];
    say(next, `${player.name} 出完所有牌，本局得 ${points} 分`);
  } else if (player.hand.length === 1) {
    if (player.saidUno) {
      next.flash = `${player.name} 喊了 UNO！只剩一张牌`;
      say(next, `${player.name}：UNO！`);
    } else {
      const drawn = takeCards(next, 2);
      player.hand.push(...drawn);
      player.saidUno = false;
      next.flash = `${player.name} 忘了喊 UNO，罚抽 ${drawn.length} 张`;
      say(next, next.flash);
    }
  } else {
    player.saidUno = false;
  }

  if (wentOut && next.winCondition !== 'elimination') {
    next.phase = 'over';
    next.winner = playerIndex;
    next.direction = 1;
    next.pendingDraw = 0;
    next.pendingDrawKind = null;
    next.pendingChallenge = null;
    return next;
  }
  if (wentOut && next.winCondition === 'elimination') {
    const remaining = next.players.filter((p) => !p.finished).length;
    if (remaining <= 1) {
      next.phase = 'over';
      next.loser = next.players.findIndex((p) => !p.finished);
      next.winner = next.finishedOrder[0];
      next.direction = 1;
      next.pendingDraw = 0;
      next.pendingDrawKind = null;
      next.pendingChallenge = null;
      say(next, `只剩一人，淘汰赛结束：${next.players[next.winner].name} 夺冠，${next.players[next.loser]?.name || ''} 垫底`);
      return next;
    }
    next.flash = `${player.name} 出完离桌，功能牌效果照常结算！其余人继续`;
  }

  if (next.pendingChallenge && card.kind !== 'wild4') next.pendingChallenge = null;

  const activeCount = next.players.filter((p) => !p.finished).length || next.players.length;
  const steps = cardStep(card, activeCount);
  if (card.kind === 'reverse') next.direction *= -1;
  if (card.kind === 'draw2') { next.pendingDraw += 2; next.pendingDrawKind = 'draw2'; }
  if (card.kind === 'wild4') { next.pendingDraw += 4; next.pendingDrawKind = 'wild4'; }
  next.turn = nextTurn(next, steps);

  if (card.kind === 'wild4' && !wentOut) {
    next.pendingChallenge = { by: playerIndex, target: next.turn, color: chosenColor, colorBefore };
    say(next, `${next.players[next.turn].name} 可质疑这张 +4`);
  } else {
    next.pendingChallenge = null;
  }
  return next;
}

export function playCard(state: UnoState, playerIndex: number, cardId: string, chosenColor: UnoColor | null = null): UnoState {
  if (state.phase !== 'playing' || state.turn !== playerIndex) return reject(state, '现在还没轮到你');
  const player = state.players[playerIndex];
  const card = player.hand.find((item) => item.id === cardId);
  if (!card) return reject(state, '找不到这张牌');
  if (!canPlay(card, state)) return reject(state, state.pendingDraw > 0 ? `先抽 ${state.pendingDraw} 张牌` : '这张牌现在不能出');

  if ((card.kind === 'wild' || card.kind === 'wild4') && !chosenColor) {
    const next = clone(state);
    next.phase = 'choosing';
    next.pendingCardId = card.id;
    next.flash = '请选择接下来要跟的颜色';
    return next;
  }
  if (chosenColor && !COLORS.includes(chosenColor)) return reject(state, '颜色无效');

  return commitPlay(clone(state), playerIndex, card, chosenColor);
}

export function chooseColor(state: UnoState, color: UnoColor): UnoState {
  if (state.phase !== 'choosing' || !COLORS.includes(color)) return reject(state, '现在不需要选颜色');
  const next = clone(state);
  const cardId = next.pendingCardId;
  const card = next.players[next.turn].hand.find((item) => item.id === cardId) as UnoCard;
  return commitPlay(next, next.turn, card, color);
}

/** Under a penalty the whole stack is drawn and the turn is skipped; otherwise one card. */
export function drawCard(state: UnoState, playerIndex: number): UnoState {
  if (state.phase !== 'playing' || state.turn !== playerIndex) return reject(state, '现在还没轮到你');
  if (state.drewCard) return reject(state, '已经摸过一张了，出掉或选择「过」');
  const next = clone(state);
  if (next.pendingChallenge && next.pendingChallenge.target === playerIndex) next.pendingChallenge = null;
  const penalty = next.pendingDraw > 0;
  if (penalty) {
    const drawn = takeCards(next, next.pendingDraw);
    next.players[playerIndex].hand.push(...drawn);
    next.players[playerIndex].saidUno = false;
    next.pendingDraw = 0;
    next.pendingDrawKind = null;
    next.drewCard = null;
    next.flash = `被罚抽 ${drawn.length} 张，跳过这一轮`;
    say(next, `${next.players[playerIndex].name} ${next.flash}`);
    next.turn = nextTurn(next);
    return next;
  }
  const drawn = takeCards(next, 1);
  const card = drawn[0] || null;
  next.players[playerIndex].hand.push(...drawn);
  next.players[playerIndex].saidUno = false;
  if (!card) {
    next.drewCard = null;
    next.flash = '牌堆已空，跳过这一轮';
    next.turn = nextTurn(next);
    return next;
  }
  if (canPlay(card, next)) {
    next.drewCard = card.id;
    next.flash = `摸到 ${describeCard(card)}，可出掉或选择「过」`;
  } else {
    next.drewCard = null;
    next.flash = `摸到 ${describeCard(card)}（无法出），跳过这一轮`;
    say(next, `${next.players[playerIndex].name} 摸了一张，无法出，跳过`);
    next.turn = nextTurn(next);
  }
  return next;
}

export function passTurn(state: UnoState, playerIndex: number): UnoState {
  if (state.phase !== 'playing' || state.turn !== playerIndex) return reject(state, '现在还没轮到你');
  if (!state.drewCard) return reject(state, '现在不需要过');
  const next = clone(state);
  next.drewCard = null;
  next.flash = `${next.players[playerIndex].name} 选择跳过`;
  say(next, `${next.players[playerIndex].name} 摸牌后选择跳过`);
  next.turn = nextTurn(next);
  return next;
}

export function nextRound(state: UnoState, seed = state.rngState): UnoState {
  const fresh = createGame({ playerCount: state.players.length, seed, winCondition: state.winCondition });
  fresh.scores = state.scores.slice();
  fresh.round = state.round + 1;
  return fresh;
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

/** Accepts both the full engine state and the server/local projection (seats). */
export function rankingOf(state: RankingSource): number[] {
  const count = (state.players || state.seats || []).length;
  if (!count) return [];
  const order = (state.finishedOrder || []).slice();
  if (state.winCondition === 'elimination' && order.length) {
    const last = state.loser != null && state.loser >= 0 ? state.loser : -1;
    return last >= 0 ? [...order, last] : order;
  }
  return Array.from({ length: count }, (_, index) => index).sort((a, b) => {
    if (a === state.winner) return -1;
    if (b === state.winner) return 1;
    return (state.scores?.[b] || 0) - (state.scores?.[a] || 0) || a - b;
  });
}

export function statusText(state: UnoState): string {
  if (state.phase === 'over') {
    if (state.winCondition === 'elimination' && state.loser != null) {
      return `淘汰赛结束：${state.players[state.winner as number].name} 夺冠，${state.players[state.loser].name} 垫底`;
    }
    return `${state.players[state.winner as number].name} 赢下这一局`;
  }
  if (state.phase === 'choosing') return '请选择颜色';
  if (state.drewCard) {
    const card = state.players[state.turn].hand.find((item) => item.id === state.drewCard);
    if (card) return `${state.players[state.turn].name} 摸到 ${describeCard(card)}，可出掉或选择「过」`;
  }
  if (state.pendingChallenge && state.pendingChallenge.target === state.turn) return `${state.players[state.turn].name} 可质疑上一张 +4`;
  if (state.pendingDraw > 0) return `${state.players[state.turn].name} 需抽 ${state.pendingDraw} 张`;
  if (state.winCondition === 'elimination' && state.finishedOrder.length > 0) {
    const remaining = state.players.filter((p) => !p.finished).length;
    return `淘汰赛 · 剩 ${remaining} 人在场 · 轮到 ${state.players[state.turn].name}`;
  }
  return `轮到 ${state.players[state.turn].name}`;
}