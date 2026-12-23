// 只导出当前席位能看到的信息。动画、文字与声音共用事件号，网络版本号不等于出牌次数。
import { topCard, legalMoves, canChallenge, rankingOf, COLOR_LABELS, describeCard, challengeCard, drawCard, playCard, passTurn, callUno, chooseColor } from './engine.js';
import { chooseAiMove } from './ai.js';

export const profiles = {
  legacy: '社团原规则',
  duel: '可质疑 · 叠罚加二',
};
export function challengeCost(s) {
  return s.profile === 'duel' ? Math.max(4, s.pendingDraw || 0) + 2 : 6;
}
export function command(s, type, data = {}) {
  if (type === 'play') return playCard(s, s.turn, data.cardId, data.chosenColor);
  if (type === 'color') return chooseColor(s, data.color);
  if (type === 'pass') return passTurn(s, s.turn);
  if (type === 'draw') return drawCard(s, s.turn);
  if (type === 'uno') return callUno(s, s.turn);
  if (type === 'challenge') return challengeCard(s, s.turn);
  return s;
}
export function aiAction(s, difficulty = 'normal') {
  const move = chooseAiMove(s, s.turn, difficulty);
  return command(s, move.type, move);
}
export function nextSeat(s, player = s.turn, direction = s.direction) {
  for (let off = 1; off <= s.players.length; off++) {
    const i = (player + direction * off + s.players.length * 2) % s.players.length;
    if (!s.players[i].finished) return i;
  }
  return player;
}
// 两个完整状态都只在引擎所在端可用，不将手牌、随机种子、判定底稿或未打出的牌号发给他人。
export function tableChange(before, after) {
  if (!before || !after || before.round !== after.round || before === after || before.phase === 'over') return null;
  const who = before.turn, old = before.players[who], now = after.players[who];
  const out = after.phase === 'over', card = topCard(after);
  const event = { who, next: out ? null : after.turn, direction: after.direction, before: before.currentColor,
    color: after.currentColor, amount: after.pendingDraw, round: after.round, ended: out };
  if (after.phase === 'choosing') return null;
  if (topCard(before)?.id !== card?.id) {
    const active = before.players.filter(p => !p.finished).length;
    return { ...event, type: 'play', kind: card.kind, card: { ...card }, out: now.finished,
      skip: !out && card.kind === 'skip' ? nextSeat(before) : null,
      again: !out && card.kind === 'reverse' && active === 2 && after.turn === who,
      drawn: Math.max(0, now.hand.length + 1 - old.hand.length),
      says: now.saidUno && now.hand.length === 1 };
  }
  if (!old.saidUno && now.saidUno) return { ...event, type:'uno' };
  if (before.pendingChallenge && !after.pendingChallenge && !after.pendingDraw && after.flash?.startsWith('质疑')) {
    const ok = after.flash.startsWith('质疑成功');
    const target = ok ? before.pendingChallenge.by : who;
    return { ...event, type:'challenge', ok, target, before: before.pendingChallenge.colorBefore || before.currentColor,
      drawn: Math.max(0, after.players[target].hand.length - before.players[target].hand.length) };
  }
  if (before.drewCard && !after.drewCard && before.turn !== after.turn) return { ...event, type:'pass' };
  if (now.hand.length > old.hand.length || before.turn !== after.turn) {
    return { ...event, type:'draw', drawn: Math.max(0, now.hand.length - old.hand.length), penalty: before.pendingDraw > 0 };
  }
  return null;
}
export function caption(e, v) {
  if (!e) return '';
  const name = id => v.seat === id ? '你' : (v.seats[id]?.name || '玩家');
  const who = name(e.who), next = e.next != null ? name(e.next) : '';
  if (e.type === 'uno') return who + '喊了 UNO！';
  if (e.type === 'pass') return who + '选择过牌';
  if (e.type === 'draw') return who + (e.penalty ? '罚抽 ' : '摸了 ') + e.drawn + ' 张';
  if (e.type === 'challenge') return (e.ok ? '质疑成功' : '质疑失败') + ' · ' + name(e.target) + '抽 ' + e.drawn + ' 张，' + next + '出牌';
  if (e.drawn) return who + '忘喊 UNO，罚抽 ' + e.drawn + ' 张';
  if (e.ended) return who + '出完手牌';
  if (e.again) return '反转 · ' + who + '再出一次';
  if (e.kind === 'reverse') return (e.direction === 1 ? '顺时针' : '逆时针') + ' · 轮到' + next;
  if (e.kind === 'skip') return '跳过' + name(e.skip) + ' · 轮到' + next;
  if (e.kind === 'wild' || e.kind === 'wild4') return who + (e.kind === 'wild4' ? '打出 +4' : '变色') + ' · 指定' + COLOR_LABELS[e.color] + '色' + (e.amount ? ' · 待抽 ' + e.amount + ' 张' : '');
  if (e.kind === 'draw2') return who + '打出 +2 · 待抽 ' + e.amount + ' 张';
  return who + '打出' + describeCard(e.card);
}
export function projectLocal(s, seq = 0, event = null) {
  const mine = s.turn === 0 && s.phase !== 'over';
  return {
    roomId:null, seat:0, seq, event, phase:s.phase === 'over'?'over':'playing', round:s.round, profile:s.profile || 'legacy',
    winCondition:s.winCondition, direction:s.direction, turn:s.turn, currentColor:s.currentColor,
    drawPileCount:s.drawPile.length, discardCount:s.discardPile.length, pendingDraw:s.pendingDraw,
    challengeBaseColor:s.pendingChallenge?.colorBefore, canChallenge:canChallenge(s,0), top:topCard(s),
    challengeColor:s.pendingChallenge?.color, winner:s.winner, loser:s.loser, needColor:s.phase === 'choosing' && mine,
    secondTop:s.discardPile.at(-2), myTurn:mine, selfHand:s.players[0].hand, legal:legalMoves(s,0),
    canCallUno:mine && s.players[0].hand.length===2 && !s.players[0].saidUno,
    selfSaidUno:s.players[0].saidUno, drewCard:mine?s.drewCard:null,
    ranking:s.phase==='over'?rankingOf(s):[], finishedOrder:s.finishedOrder, log:s.log, scores:s.scores,
    seats:s.players.map((pl,i)=>({kind:i?'ai':'human',handCount:pl.hand.length,name:pl.name,finished:pl.finished,
      score:s.scores[i],saidUno:pl.saidUno,connected:true})), messages:[], rtc:[] };
}
