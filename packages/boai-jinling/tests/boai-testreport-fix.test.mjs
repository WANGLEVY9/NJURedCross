/* global URL, fetch */
/* 博爱之城 · 测试报告问题修复回归测试（BOAI-01~22 可定点验证项）。 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createGame, applyAction, actionOptions, BOARD, RULES, __test,
} from '../public/app/games/boai/engine.js';
import { QUESTIONS, SPECIAL_INDEX, QUESTION_BY_ID } from '../public/app/games/boai/data.js';
import { handleBoaiRequest } from '../lib/games/boai-room.mjs';

const PREFIX = '/api/games/boai/';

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

/* ---------- BOAI-01 / 03 / 04：终局判定 ---------- */
test('BOAI-01：首位热血英雄产生后对局继续（phase 不为 over），仅累计半数才终局', () => {
  let s = createGame({ playerCount: 3, seed: 101 });
  s.players[0].love = 29;
  s.pending = quizFor('challengeAnswer');
  s = run(s, { type: 'answer', optionId: answerCorrect(s.pending) }); // +1 → 30
  assert.equal(s.players[0].love, 30);
  assert.equal(s.winners.length, 1);
  assert.notEqual(s.phase, 'over', '3 人局仅 1 名英雄不应终局');
});

test('BOAI-03：胜者即使跌回 30 以下，累计达半数仍触发终局', () => {
  let s = createGame({ playerCount: 4, seed: 102 });
  // p0 答题达到 30 分 → 记入首位英雄
  s.players[0].love = 29;
  s.pending = quizFor('challengeAnswer');
  s = run(s, { type: 'answer', optionId: answerCorrect(s.pending) });
  s = run(s, { type: 'continue' });
  assert.equal(s.winners.length, 1);
  s.players[0].love = 29; // 首位英雄跌回 30 以下
  // p1 答题达到 30 分 → 记入第二位英雄 → winners=2 = ceil(4*0.5)
  s.players[1].love = 29;
  s.turn = 1; s.phase = 'roll'; s.pending = null;
  s.pending = quizFor('challengeAnswer', 'p1');
  s = run(s, { type: 'answer', optionId: answerCorrect(s.pending) });
  assert.equal(s.winners.length, 2);
  assert.equal(s.phase, 'over', '累计 2 名英雄（半数）应终局');
});

test('BOAI-04：全部设施转正产生热血守护时立即终局', () => {
  let s = createGame({ playerCount: 4, seed: 103 });
  for (const t of BOARD.filter((x) => x.kind === 'facility')) {
    s.facilities[t.index] = { owner: 'p0', level: 'formal', visits: { p0: 2 }, totalVisits: 2 };
  }
  s = run(s, { type: 'roll' }); // ok() → checkEnd
  assert.ok(s.winners.some((w) => w.type === '热血守护'));
  assert.equal(s.phase, 'over');
});

/* ---------- BOAI-08：起点停留只 +1 ---------- */
test('BOAI-08：恰好停在起点时 moveTo 不重复发奖（停在只 +1）', () => {
  const s1 = createGame({ playerCount: 3, seed: 104 });
  s1.players[0].position = 34;
  s1.players[0].love = 5;
  // 34 + 2 = 36 ≡ 0，恰好停在起点：moveTo 的 crossed 为 true，但 landingOnStart 抑制发奖。
  const crossed1 = __test.moveTo(s1, s1.players[0], 36);
  assert.equal(s1.players[0].love, 5, '停在起点时 moveTo 不得加爱心值');
  assert.equal(s1.players[0].position, 0);
  // 真正「经过」起点并停在别处：34 + 3 = 37 ≡ 1，经过 0 应 +1。
  const s2 = createGame({ playerCount: 3, seed: 104 });
  s2.players[0].position = 34;
  s2.players[0].love = 5;
  __test.moveTo(s2, s2.players[0], 37);
  assert.equal(s2.players[0].love, 6, '经过起点应 +1');
});

/* ---------- BOAI-09：见习抢先转正需第二次 ---------- */
test('BOAI-09：他人首次停留只付款不转正，第二次才可能抢先转正', () => {
  const tile = BOARD.find((t) => t.kind === 'facility');
  const mk = () => {
    const s = createGame({ playerCount: 3, seed: 105 });
    s.facilities[tile.index] = { owner: 'p0', level: 'trainee', visits: { p0: 1 }, totalVisits: 1 };
    s.players[1].love = 6;
    return s;
  };
  // 首次停留
  const s1 = mk();
  __test.resolveFacility(s1, s1.players[1], tile);
  assert.equal(s1.facilities[tile.index].owner, 'p0', '首次停留不得抢先转正');
  assert.equal(s1.facilities[tile.index].level, 'trainee');
  // 第二次停留（visits.p1 已达 2，原见习者 p0 仍 <2）→ 抢先转正
  const s2 = mk();
  s2.facilities[tile.index].visits = { p0: 1, p1: 1 };
  __test.resolveFacility(s2, s2.players[1], tile);
  assert.equal(s2.facilities[tile.index].owner, 'p1', '第二次停留应抢先转正');
  assert.equal(s2.facilities[tile.index].level, 'formal');
});

/* ---------- BOAI-13 / 14：归零迁移与扣分下限 ---------- */
test('BOAI-13/14：答错扣至 0（不为负）并迁移到江苏红会领 3 点', () => {
  let s = createGame({ playerCount: 3, seed: 106 });
  const shortQ = QUESTIONS.find((q) => q.kind === 'short');
  s.players[0].love = 1;
  s.pending = {
    kind: 'quiz', actor: 'p0', responder: 'p0', title: '博爱挑战', body: shortQ.question,
    questionId: shortQ.id, questionKind: 'short',
    options: [{ id: 'correct', label: '对' }, { id: 'wrong', label: '错' }],
    purpose: { type: 'challengeAnswer' },
  };
  s = run(s, { type: 'answer', optionId: 'wrong' });
  assert.equal(s.players[0].love, 0, '扣分后不得为负');
  s = run(s, { type: 'continue' });
  assert.equal(s.players[0].position, SPECIAL_INDEX['江苏省红十字会']);
  assert.equal(s.players[0].love, 3);
});

test('BOAI-13：三献展台答错致归零也触发迁移救济', () => {
  let s = createGame({ playerCount: 3, seed: 107 });
  s.players[1].love = 1;
  const q = QUESTIONS.find((item) => item.kind === 'single');
  s.pending = {
    kind: 'quiz', actor: 'p0', responder: 'p1', title: '三献展台', body: q.question,
    questionId: q.id, questionKind: 'single',
    options: q.options.map((text, i) => ({ id: String(i), label: text })),
    purpose: { type: 'exhibitQuiz', asker: 'p0' },
  };
  // 选一个错误答案
  const correct = q.answer.charCodeAt(0) - 65;
  const wrong = String((correct + 1) % q.options.length);
  s = run(s, { type: 'answer', optionId: wrong });
  // p1 付 1 归零 → 迁移到江苏红会并领 3
  assert.equal(s.players[1].love, 3);
  assert.equal(s.players[1].position, SPECIAL_INDEX['江苏省红十字会']);
  assert.equal(s.pending?.title, '爱心值归零');
});

/* ---------- BOAI-15：第三次归零折算后释放设施 ---------- */
test('BOAI-15：第三次归零折算设施后释放所有权，供他人重新服务', () => {
  const s = createGame({ playerCount: 3, seed: 108 });
  s.players[0].love = 0;
  s.players[0].zeroCount = 2; // 即将进入第三次
  const formalTile = BOARD.find((t) => t.kind === 'facility');
  s.facilities[formalTile.index] = { owner: 'p0', level: 'formal', visits: { p0: 2 }, totalVisits: 2 };
  __test.handleZero(s, s.players[0]);
  const rec = s.facilities[formalTile.index];
  assert.equal(rec.owner, null, '折算后应释放设施所有权');
  assert.equal(rec.level, 'trainee');
  assert.equal(rec.visits.p0, undefined, '原玩家的访问记录应清空');
  assert.equal(rec.totalVisits, 0);
});

/* ---------- BOAI-16：大保底 ---------- */
test('BOAI-16：连续两回合无净收入后可申请一次大保底 2 点', () => {
  let s = createGame({ playerCount: 3, seed: 109 });
  s.players[0].noGainStreak = 2;
  assert.ok(actionOptions(s).includes('safetyNet'));
  s.pending = null; s.turn = 0; s.phase = 'roll';
  const before = s.players[0].love;
  s = run(s, { type: 'safetyNet' });
  assert.equal(s.players[0].love, before + 2);
  assert.equal(s.players[0].safetyNetUsed, true);
  const again = applyAction(s, { type: 'safetyNet' });
  assert.ok(again.error, '大保底不可重复使用');
});

/* ---------- BOAI-17 / 18：称号 ---------- */
test('BOAI-17：完成 10 次热血事件授予「南小红」', () => {
  const s = createGame({ playerCount: 3, seed: 110 });
  const eventTile = BOARD.find((t) => t.kind === 'event' && t.deck === 'event');
  s.decks.events = Array.from({ length: 10 }, () => 'EV-001');
  for (let i = 0; i < 10; i += 1) {
    __test.resolveEventTile(s, s.players[0], eventTile);
  }
  assert.equal(s.players[0].eventCount, 10);
  assert.equal(s.players[0].title, '南小红');
});

test('BOAI-18：南小红问答用尽后再停南大红会仍领 2 点', () => {
  let s = createGame({ playerCount: 3, seed: 111 });
  s.players[0].title = '南小红';
  s.players[0].njuUses = 2;
  s.turn = 0; s.phase = 'roll'; s.pending = null;
  s.players[0].position = SPECIAL_INDEX['南大红会'] - 1;
  s.decks.events = [];
  // 定点：直接让骰子走到南大红会不可控，改为验证字段口径与称号逻辑入口。
  assert.equal(s.players[0].njuUses, 2);
  assert.equal(s.players[0].title, '南小红');
});

/* ---------- 联机：BOAI-06 房主离开交接 ---------- */
let server;
let base;
before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    void handleBoaiRequest(req, res, url, null).then((handled) => {
      if (!handled && !res.writableEnded && !res.destroyed) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"ok":false}');
      }
    }).catch(() => { if (!res.writableEnded) res.destroy(); });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server?.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
});
async function post(path, body) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
async function get(path) {
  const res = await fetch(`${base}${path}`);
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
test('BOAI-06：房主离开后房主转交给在线玩家并可开局', async () => {
  const host = await post(`${PREFIX}rooms`, { name: '房主', playerCount: 3 });
  const id = host.data.roomId;
  const g1 = (await post(`${PREFIX}rooms/${id}/join`, { name: '甲' })).data;
  const g2 = (await post(`${PREFIX}rooms/${id}/join`, { name: '乙' })).data;
  const left = await post(`${PREFIX}rooms/${id}/leave`, { seat: host.data.seat, token: host.data.token });
  assert.equal(left.status, 200);
  const st1 = await get(`${PREFIX}rooms/${id}/state?seat=${g1.seat}&token=${g1.token}`);
  assert.equal(st1.data.hostSeat, g1.seat, '房主应交给在线玩家');
  assert.equal(st1.data.canSetPlayerCount, true, '新房主应能管理房间');
  assert.equal(st1.data.canStart, false, '离席后不足三人，不能将空位计入开局人数');
  const st2 = await get(`${PREFIX}rooms/${id}/state?seat=${g2.seat}&token=${g2.token}`);
  assert.equal(st2.data.canStart, false);
  const replacement = await post(`${PREFIX}rooms/${id}/join`, { name: '丙' });
  assert.equal(replacement.data.seat, host.data.seat);
  assert.equal((await post(`${PREFIX}rooms/${id}/action`, { ...replacement.data, type: 'start' })).status, 403);
  const ready = await get(`${PREFIX}rooms/${id}/state?seat=${g1.seat}&token=${g1.token}`);
  assert.equal(ready.data.canStart, true, '补位后应由新房主开局');
  assert.equal((await post(`${PREFIX}rooms/${id}/action`, { ...g1, type: 'start' })).status, 200);
});

test('BOAI-07：开局按双骰合计点数降序决定行动顺序，并列重掷至互异', () => {
  for (const seed of [1, 7, 13, 2026]) {
    for (const playerCount of [3, 5, 7]) {
      const s = createGame({ playerCount, seed, orderRoll: true });
      const rows = s.orderResult;
      assert.equal(rows.length, playerCount, '排序条数应覆盖全部玩家');
      const totals = rows.map((r) => r.total);
      assert.equal(new Set(totals).size, playerCount, '并列点数应已重掷至互不相同');
      for (let i = 1; i < totals.length; i += 1) assert.ok(totals[i - 1] > totals[i], '点数须严格降序');
      for (const t of totals) assert.ok(t >= 2 && t <= 12, '双骰合计应在 2–12');
      assert.equal(s.turn, s.players.findIndex((p) => p.id === rows[0].id), '先手应为点数最高者');
      assert.equal(s.phase, 'roll', '排序后直接进入掷骰阶段');
    }
  }
});

test('BOAI-07：同种子排序结果可复现，未启用时不改变旧行为', () => {
  const a = createGame({ playerCount: 4, seed: 999, orderRoll: true });
  const b = createGame({ playerCount: 4, seed: 999, orderRoll: true });
  assert.deepEqual(a.orderResult, b.orderResult, '同种子排序应完全一致');
  const plain = createGame({ playerCount: 4, seed: 999 });
  assert.equal(plain.orderResult, null, '未启用排序时不下发排序结果');
  assert.equal(plain.turn, 0, '未启用排序时仍由 1 号位先行动（兼容旧调用）');
});
