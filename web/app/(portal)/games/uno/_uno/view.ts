/**
 * Unified table view — port of the projection helpers in portal/pages/uno.js.
 * Local play folds the full engine state into the same shape the server sends,
 * so one renderer serves both modes and never sees another player's hand.
 */
import {
  canChallenge, legalMoves, statusText, topCard,
  type UnoCard, type UnoColor, type UnoState, type WinCondition,
} from './engine';
import type { Difficulty } from './ai';

export type SeatPosition = 'bottom' | 'top' | 'left' | 'right';
export type GameMode = 'local' | 'online';

export interface UnoSeat {
  name: string;
  kind: 'human' | 'ai';
  connected: boolean;
  auto: boolean;
  handCount: number;
  saidUno: boolean;
  finished?: boolean;
  score: number;
  isHost: boolean;
}

export interface UnoMessage {
  id: string;
  seat: number;
  name: string;
  text: string;
  ts?: number;
}

export interface UnoSignal {
  from: number;
  to: number | null;
  ts: number;
  signal: unknown;
}

export interface UnoView {
  mode: GameMode;
  roomId: string | null;
  seat: number;
  phase: 'lobby' | 'playing' | 'over';
  hostSeat: number;
  seats: UnoSeat[];
  round: number;
  scores: number[];
  turn: number;
  direction: number;
  currentColor: UnoColor | null;
  pendingDraw: number;
  drawPileCount: number;
  discardCount: number;
  top: UnoCard | null;
  secondTop: UnoCard | null;
  status: string;
  log: string[];
  flash: string;
  winner: number | null;
  loser: number | null;
  finishedOrder: number[];
  winCondition: WinCondition;
  selfHand: UnoCard[];
  legal: string[];
  myTurn: boolean;
  selfSaidUno: boolean;
  drewCard: string | null;
  needColor: boolean;
  canChallenge: boolean;
  challengeColor: UnoColor | null;
  messages: UnoMessage[];
  version: number;
  canStart?: boolean;
  canAddAi?: boolean;
  difficulty?: Difficulty;
  ranking?: number[];
  rematchVotes?: number[];
  rematchNeeded?: number;
  rtc?: UnoSignal[];
}

export interface RoomSession {
  roomId: string;
  seat: number;
  token: string;
  name: string;
}

export const BACK_IMAGE = '/assets/uno/back.webp';
/** Computer think/play interval; the server uses UNO_AI_DELAY_MS (1200ms default). */
export const AI_DELAY = 1100;

export const AVATARS = ['xiaohong', 'xiaonan', 'xiaosuhe', 'gege'];
const AVATAR_BY_NAME: [RegExp, string][] = [
  [/格格/, 'gege'],
  [/小红/, 'xiaohong'],
  [/小南/, 'xiaonan'],
  [/苏荷/, 'xiaosuhe'],
];

export const avatarImage = (key: string) => `/assets/uno/avatar-${key}.webp`;

/** Match a name to its character, otherwise fill the next unused avatar per seat. */
export function avatarKeysFor(seats: { name?: string }[] | null | undefined): string[] {
  const used = new Set<string>();
  return (seats || []).map((entry, index) => {
    const matched = AVATAR_BY_NAME.find(([re]) => re.test(entry?.name || ''))?.[1];
    const key = (matched && !used.has(matched))
      ? matched
      : (AVATARS.find((item) => !used.has(item)) || AVATARS[index % AVATARS.length]);
    used.add(key);
    return key;
  });
}

/** The centre arrow points right by default and rotates towards the active seat. */
export const TURN_ANGLE: Record<SeatPosition, number> = { right: 0, bottom: 90, left: 180, top: 270 };

export function localView(state: UnoState): UnoView {
  const myTurn = state.turn === 0 && state.phase !== 'over';
  return {
    mode: 'local',
    roomId: null,
    seat: 0,
    phase: state.phase === 'over' ? 'over' : 'playing',
    hostSeat: 0,
    seats: state.players.map((player, index) => ({
      name: player.name,
      kind: player.isHuman ? 'human' : 'ai',
      connected: true,
      auto: false,
      handCount: player.hand.length,
      saidUno: player.saidUno,
      finished: Boolean(player.finished),
      score: state.scores[index],
      isHost: index === 0,
    })),
    round: state.round,
    scores: state.scores.slice(),
    turn: state.turn,
    direction: state.direction,
    currentColor: state.currentColor,
    pendingDraw: state.pendingDraw,
    drawPileCount: state.drawPile.length,
    discardCount: state.discardPile.length,
    top: topCard(state),
    secondTop: state.discardPile.length > 1 ? state.discardPile[state.discardPile.length - 2] : null,
    status: statusText(state),
    log: state.log.slice(-6),
    flash: state.flash || '',
    winner: state.winner,
    loser: state.loser,
    finishedOrder: state.finishedOrder.slice(),
    winCondition: state.winCondition,
    selfHand: state.players[0].hand.slice(),
    legal: myTurn ? legalMoves(state, 0) : [],
    myTurn,
    selfSaidUno: Boolean(state.players[0].saidUno),
    drewCard: state.drewCard || null,
    needColor: state.phase === 'choosing' && myTurn,
    canChallenge: canChallenge(state, 0),
    challengeColor: state.pendingChallenge?.color || null,
    messages: [],
    version: state.discardPile.length + state.drawPile.length,
  };
}

/** Placeholder shown right after create/join, before the first pushed frame. */
export function emptyRoomView(session: RoomSession): UnoView {
  return {
    mode: 'online',
    roomId: session.roomId,
    seat: session.seat,
    hostSeat: 0,
    phase: 'lobby',
    seats: Array.from({ length: session.seat + 1 }, (_, index) => ({
      name: index === session.seat ? session.name : '同学',
      kind: 'human', connected: true, auto: false,
      handCount: 0, saidUno: false, score: 0, isHost: index === 0,
    })),
    selfHand: [], legal: [], log: [], flash: '', status: '等待玩家加入',
    myTurn: false, needColor: false, scores: [], round: 1,
    selfSaidUno: false,
    top: null, secondTop: null, currentColor: null, pendingDraw: 0,
    drawPileCount: 0, discardCount: 0, direction: 1, turn: 0,
    drewCard: null, messages: [],
    canStart: false, canAddAi: true, version: 0,
    winCondition: 'first',
    winner: null, loser: null, finishedOrder: [], canChallenge: false, challengeColor: null,
  };
}

/** Relative seating: next player on the left, opposite on top, previous on the right. */
export function seatPosition(count: number, me: number, index: number): SeatPosition {
  const rel = (index - me + count) % count;
  if (rel === 0) return 'bottom';
  if (count === 2) return 'top';
  if (count === 3) return rel === 1 ? 'left' : 'right';
  return rel === 1 ? 'left' : rel === 2 ? 'top' : 'right';
}

export const WIN_CONDITIONS: { value: WinCondition; label: string }[] = [
  { value: 'first', label: '有人先出完即结束' },
  { value: 'elimination', label: '玩到倒数第二位出完' },
];

export const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: '轻松' },
  { value: 'normal', label: '标准' },
  { value: 'hard', label: '硬核' },
];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: '轻松', normal: '标准', hard: '硬核' };

export const SCALE_MIN = 0.75;
export const SCALE_MAX = 1.35;
export const SCALE_STEP = 0.1;

export function clampScale(next: number): number {
  return Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(next * 10) / 10));
}

export function cardSignature(card: UnoCard | null | undefined): string {
  if (!card) return '';
  return card.id ? `id:${card.id}` : `${card.color || '-'}:${card.kind || '-'}:${card.value ?? '-'}`;
}

export interface AnnounceSnapshot {
  seats: { saidUno: boolean; handCount: number }[];
  phase: string;
  winner: number | null;
  loser: number | null;
  winCondition: WinCondition;
  discardCount: number;
  topSig: string;
}

export type AnnounceEvent =
  | { kind: 'played'; card: UnoCard }
  | { kind: 'uno' }
  | { kind: 'oneCard'; name: string }
  | { kind: 'win'; name: string; mine: boolean }
  | { kind: 'lose' };

export function announceSnapshot(view: UnoView): AnnounceSnapshot {
  return {
    seats: (view.seats || []).map((entry) => ({ saidUno: entry.saidUno, handCount: entry.handCount })),
    phase: view.phase,
    winner: view.winner,
    loser: view.loser,
    winCondition: view.winCondition,
    discardCount: view.discardCount,
    topSig: cardSignature(view.top),
  };
}

/** Only genuinely new events speak: the discard pile must grow and the top must change. */
export function announceEvents(prev: AnnounceSnapshot | null, view: UnoView): AnnounceEvent[] {
  if (!prev) return [];
  const events: AnnounceEvent[] = [];
  const seats = view.seats || [];
  const topSig = cardSignature(view.top);
  const nowDiscard = Number(view.discardCount || 0);
  const prevDiscard = Number(prev.discardCount || 0);
  if (nowDiscard > prevDiscard && topSig && topSig !== prev.topSig && view.top) {
    events.push({ kind: 'played', card: view.top });
  }
  seats.forEach((entry, index) => {
    const before = prev.seats[index] || { saidUno: false, handCount: 0 };
    const shouted = Boolean(entry.saidUno) && !before.saidUno;
    if (shouted) events.push({ kind: 'uno' });
    else if (entry.handCount === 1 && (before.handCount || 0) > 1) events.push({ kind: 'oneCard', name: entry.name });
  });
  if (view.phase === 'over' && prev.phase !== 'over' && view.winner != null) {
    if (view.winCondition === 'elimination') {
      if (view.loser === view.seat) events.push({ kind: 'lose' });
    } else {
      events.push({ kind: 'win', name: view.seats[view.winner]?.name || '', mine: view.winner === view.seat });
    }
  }
  return events;
}

export const RULE_LINES = [
  '牌组为标准 108 张：四色 0–9、每色加二 / 禁止 / 反转各两张，另有变色与加四各四张。',
  '只能打出与底牌同色、同数字或同类型的牌；变色与加四随时可出，打出后由出牌者指定颜色。',
  '加二让下家罚抽 2 张并跳过、加四罚抽 4 张并跳过；禁止跳过一位；反转改变出牌方向（两人局按禁止处理）。',
  '手里剩两张、即将打出倒数第二张时，要先点手牌区的「喊 UNO!」；忘了喊就出到剩一张，会立刻罚抽 2 张（电脑会自动喊）。出完牌按其他玩家剩余手牌计分（数字按面值、功能牌 20、万能牌 50）。',
  '联机模式由服务端判定，你看不到别人的手牌；断线 30 秒后该席位由电脑托管，重连即收回。房间数据只在内存，服务器重启即清空。',
  '万能牌（变色 / 加四）任何时候都能出，不受当前颜色、手里是否有同色牌、是否被罚的限制，打出后由出牌者指定下一位要跟的颜色；被罚时出变色牌会把待罚张数留给下家，出加四则继续累加。',
  '罚牌可叠加：+2 罚牌只能再用 +2 叠，+4 罚牌只能再用 +4 叠（不能用 +2 叠 +4）。被 +4 时可手动点「质疑 +4」：若出牌者手里有出牌前的当前色牌，他自罚整叠；否则质疑者罚抽 6 张。电脑不会主动质疑。主动抽牌：若摸到能出的牌，可立即出掉，也可点「过」跳过；摸到的牌不能出则自动跳过。首张功能牌不触发效果。',
  '胜负判定可选（人机练习在牌桌上方切换，联机由房主在开局前设定）：①「有人先出完即结束」——标准玩法，第一位出完手牌者获胜；②「玩到倒数第二位出完」——淘汰赛，出完牌的人离桌、其余人继续，直到只剩最后一人（垫底）才结束，最先出完者夺冠。淘汰制下会给出完整名次表，并按名次记入联机战绩。',
  '淘汰制下出完牌的那一张功能牌照常结算：禁止会跳过一位、反转会改方向（只剩两人时按禁止处理）、加二 / 加四照常罚给在场下家。',
  '手牌可一键排序：按色为红→黄→绿→蓝→紫（万能牌），同色内按数字 0-9、反转、禁止、+2 排列；按点以牌型/点数为主序。排序只改显示顺序，出牌仍按牌本身、不会点错；张数再多也会自动缩放牌宽。昵称过长会换行缩字号，悬停可看全名；中央箭头与文字随时指出当前出牌人。顶栏「全屏 / A− / A+」可自由调整画面大小，手机建议横屏游玩。',
  '顶栏可开启内置 BGM（程序化合成、无外部音频文件、默认关闭）并调音量；联机房间可开「连麦」与同学语音（需允许麦克风，默认关闭）。语音走 WebRTC 直连 + 房间同源信令，不经过第三方服务器；跨公网 NAT 时若连不上，需由管理员配置 TURN 服务器。',
  '聊天记录与输入框已内置在牌桌左上角，出牌记录在右上角，都不必滚到页面底部查看；消息会从发言者的 Q 版头像旁冒出气泡，并沿牌桌顶部飘过弹幕（气泡与弹幕只在牌桌范围内显示）。可在「本局规则」条右侧一键关闭浮层。人机练习也能发本地弹幕自娱（只在本机显示、不联网、不留存）。',
  '全部牌面为南京大学红十字会学生分会「南小红」原创手绘，本游戏为非官方、非商业用途的内部娱乐功能。',
];