/* global URL */
/* 博爱之城 · 修订版复测验收报告问题回归测试（13 失败点 / 8 项部分通过 / 2 类卡局）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  createGame, applyAction, BOARD, __test,
} from '../public/app/games/boai/engine.js';
import { QUESTIONS, QUESTION_BY_ID, SPECIAL_INDEX } from '../public/app/games/boai/data.js';

function run(state, action) {
  const result = applyAction(state, action);
  assert.equal(result.error, null, result.error || '');
  return result.state;
}
const quizFor = (type, seat = 'p0') => {
  const q = QUESTIONS.find((item) => item.kind === 'single');
  return {
    kind: 'quiz', actor: seat, responder: seat, title: '定点题', body: q.question,
    questionId: q.id, questionKind: 'single',
    options: q.options.map((text, i) => ({ id: String(i), label: text })),
    purpose: { type },
  };
};
const answerCorrect = (pending) => String(QUESTION_BY_ID[pending.questionId].answer.charCodeAt(0) - 65);

/* ---------- 复测 4.1：终局答题反馈弹窗 ---------- */
test('复测4.1：答题达成终局时清除反馈弹窗，终局画面接管', () => {
  let s = createGame({ playerCount: 4, seed: 2101 });
  s.players[1].love = 30; // 已有 1 名英雄，p0 达标后累计 2 人（半数）终局
  s.players[0].love = 29;
  s.pending = quizFor('challengeAnswer', 'p0');
  s = run(s, { type: 'answer', optionId: answerCorrect(s.pending) });
  assert.equal(s.phase, 'over');
  assert.equal(s.pending, null, '终局时不得残留答题反馈弹窗');
});

test('复测4.1：非终局时答题反馈弹窗保留', () => {
  let s = createGame({ playerCount: 4, seed: 2102 });
  s.players[0].love = 20;
  s.pending = quizFor('challengeAnswer', 'p0');
  s = run(s, { type: 'answer', optionId: answerCorrect(s.pending) });
  assert.notEqual(s.phase, 'over');
  assert.equal(s.pending?.kind, 'info', '非终局应保留反馈弹窗');
});

/* ---------- 复测 4.1：只剩一人时三献展台 ---------- */
test('复测4.1：只剩一名在场玩家时三献展台跳过，不产生空目标弹窗', () => {
  const s = createGame({ playerCount: 3, seed: 2103 });
  s.players[1].retired = true;
  s.players[2].retired = true;
  const tile = BOARD[SPECIAL_INDEX['三献展台']];
  const pending = __test.resolveSpecial(s, s.players[0], tile);
  assert.equal(pending, null, '无合法对象时应跳过展台效果');
  assert.ok(s.log.some((e) => e.text.includes('跳过科普效果')));
});

test('复测4.1：有多名在场玩家时三献展台仍产生目标弹窗', () => {
  const s = createGame({ playerCount: 3, seed: 2104 });
  const tile = BOARD[SPECIAL_INDEX['三献展台']];
  const pending = __test.resolveSpecial(s, s.players[0], tile);
  assert.equal(pending?.kind, 'target');
});

/* ---------- BOAI-07：行动顺序与轮次 ---------- */
test('BOAI-07复测：整轮严格按公示顺序轮转，整轮完成才加轮', () => {
  let s = createGame({ playerCount: 3, seed: 2105, orderRoll: true });
  const order = s.orderResult.map((r) => Number(r.id.slice(1)));
  assert.equal(s.turn, order[0], '首位应与公示一致');
  const startRound = s.round;
  for (let i = 1; i < order.length; i += 1) {
    s.turn = order[i - 1];
    s.pending = { kind: 'info', actor: `p${s.turn}`, title: '', body: '', after: 'endTurn' };
    s = run(s, { type: 'continue' });
    assert.equal(s.turn, order[i], `第 ${i + 1} 位应按公示顺序行动`);
    assert.equal(s.round, startRound, '整轮未完成不得加轮');
  }
  s.pending = { kind: 'info', actor: `p${order[order.length - 1]}`, title: '', body: '', after: 'endTurn' };
  s = run(s, { type: 'continue' });
  assert.equal(s.round, startRound + 1, '整轮完成后才加一轮');
  assert.equal(s.turn, order[0], '新一轮回到公示首位');
});

test('BOAI-07复测：未启用排序时仍按座位顺序且加轮正确', () => {
  let s = createGame({ playerCount: 3, seed: 2106 });
  s.round = 5;
  for (let i = 0; i < 3; i += 1) {
    s.pending = { kind: 'info', actor: `p${s.turn}`, title: '', body: '', after: 'endTurn' };
    s = run(s, { type: 'continue' });
  }
  assert.equal(s.turn, 0);
  assert.equal(s.round, 6);
});

/* ---------- BOAI-10~12：双点连动与下一回合效果分离 ---------- */
test('BOAI-10复测：双点连动不提前消费下一回合的暂停', () => {
  let s = createGame({ playerCount: 3, seed: 2107 });
  s.players[0].skippedTurns = 1;
  s.immediateChain = true; // 处于双点原地连动
  s.pending = null;
  s = run(s, { type: 'roll' });
  assert.equal(s.players[0].skippedTurns, 1, '连动不得消费下一回合的暂停');
  // 下一轮到该玩家时才暂停
  s.turn = 0; s.phase = 'roll'; s.pending = null; s.immediateChain = false;
  s = run(s, { type: 'roll' });
  assert.equal(s.players[0].skippedTurns, 0, '下一回合应消费暂停');
  assert.equal(s.pending?.title, '暂停一回合');
});

test('BOAI-11/12复测：双点连动不提前消耗下一回合的额外行动', () => {
  let s = createGame({ playerCount: 3, seed: 2108 });
  s.players[0].extraTurns = 1;
  s.immediateChain = true;
  s.pending = null;
  s = run(s, { type: 'roll' });
  assert.equal(s.players[0].extraTurns, 1, '连动不得消费额外行动');
});

/* ---------- BOAI-14：扣款钳制与救济 ---------- */
test('BOAI-14复测：首次进空设施扣款钳制到0，返还额为实际支付额', () => {
  const tile = BOARD.find((t) => t.kind === 'facility' && t.cost >= 2);
  const s = createGame({ playerCount: 3, seed: 2109 });
  const p = s.players[0];
  p.love = 1;
  const pending = __test.resolveFacility(s, p, tile);
  assert.equal(p.love, 0, '扣款应钳制到 0，不得出现负余额');
  assert.equal(pending.purpose.amount, 1, '返还额应为实际支付额');
});

test('BOAI-14复测：热血事件扣款钳制，归零救济后为3点', () => {
  const s = createGame({ playerCount: 3, seed: 2110 });
  const p = s.players[0];
  p.love = 1;
  __test.applyEventCard(s, p, { id: 'EV-008', name: '静思期反悔', effect: '扣除 2 点' });
  assert.equal(p.love, 0, '热血事件扣款应钳制到 0');
  __test.handleZero(s, p);
  assert.equal(p.love, 3, '首次归零救济后应为 3 点');
});

/* ---------- BOAI-16：领取前告知本回合结束 ---------- */
test('BOAI-16复测：大保底按钮与规则说明在领取前明确告知本回合结束', async () => {
  const src = await readFile(new URL('../public/app/portal/pages/boai.js', import.meta.url), 'utf8');
  assert.match(src, /申请大保底 \+2（本回合结束）/);
  assert.match(src, /领取后当前回合立即结束/);
});

// BOAI-19. Narrow screens use an explicit seat for everyone instead of a "+N"
// counter. The browser test in positions.py also measures the rendered bounds.
test('BOAI-19复测：窄屏起点格的所有座位号可换行，棋子不会被裁切', async () => {
  const [tableSrc, cssSrc] = await Promise.all([
    readFile(new URL('../public/app/games/boai/table.js', import.meta.url), 'utf8'),
    readFile(new URL('../public/styles/boai.css', import.meta.url), 'utf8'),
  ]);
  assert.match(tableSrc, /classList\.toggle\('crowd',n>4\)/);
  assert.match(tableSrc, /labels=list\.map\(id=>I\('seat-label .*String\(id\+1\)/);
  assert.match(tableSrc, /I\('seat-labels',\.\.\.labels\)/);
  assert.match(cssSrc, /\.crowd \.figure-stack\{display:none\}/);
  assert.match(cssSrc, /\.crowd \.seat-labels\{[^}]*flex-wrap:wrap/);
  assert.match(cssSrc, /\.crowd \.seat-label\{flex:0 0 23%/);
});
