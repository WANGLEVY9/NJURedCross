import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, applyAction, project, actionOptions } from '../public/app/games/boai/engine.js';
import { QUESTION_BY_ID } from '../public/app/games/boai/data.js';

const act = (s, type, data = {}) => {
  const result = applyAction(s, { type, ...data });
  assert.ifError(result.error);
  return result.state;
};
const answer = (s, correct = true) => {
  const q = QUESTION_BY_ID[s.pending.questionId];
  const index = q.answer.trim().toUpperCase().charCodeAt(0) - 65;
  const optionId = q.kind === 'single' ? String((index + Number(!correct)) % q.options.length)
    : correct ? 'correct' : 'wrong';
  return act(s, 'answer', { optionId });
};
const reload = s => JSON.parse(JSON.stringify(s));
const ledger = s => s.bills[0].events;
function reconciled(s) {
  const b = s.bills[0];
  const ids = b.events.map(e => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(b.after, b.before + b.events.reduce((sum, e) => sum + (e.seat === b.seat ? e.delta || 0 : 0), 0));
  assert.equal(b.after, s.players[b.seat].love);
  assert.equal(b.end, s.players[b.seat].position);
}

test('待实物核对的题保留索引，不能抽到 004 或 017（旧版种子 36 会抽到 004）', () => {
  for (const id of ['BT-01-004', 'BT-01-017']) assert.ok(QUESTION_BY_ID[id]);
  for (let seed = 1; seed <= 500; seed++) {
    let s = act(createGame({ seed }), 'roll');
    if (s.pending?.kind === 'choice') s = act(s, 'choose', { optionId: 'answer' });
    assert.doesNotMatch(s.pending?.questionId || '', /^BT-01-0(04|17)$/);
  }
});

test('双点抵达市红会，连掷不提前消耗加步，下一回合正常走格只用一次', () => {
  let s = createGame({ playerCount: 3, seed: 3 });
  s.players[0].position = 5; // 3 + 3
  s = act(s, 'roll');
  assert.equal(s.players[0].position, 11);
  s = act(s, 'continue');
  assert.equal(s.immediateChain, true);
  s.rngState = createGame({ seed: 2 }).rngState; // 3 + 2
  s = act(s, 'roll');
  assert.equal(s.players[0].position, 16);
  assert.equal(s.players[0].extraSteps, 3);
  s = act(s, 'continue');
  assert.equal(s.turn, 1);
  s.turn = 0;
  s.rngState = createGame({ seed: 2 }).rngState;
  s = act(s, 'roll');
  assert.equal(s.players[0].position, 24);
  assert.equal(s.players[0].extraSteps, 0);
  assert.equal(ledger(s).find(e => e.type === 'roll').extraSteps, 3);
});

test('双六直达特殊格，不把未走的加步清零；暂停也不消耗', () => {
  const s = createGame({ seed: 51 });
  s.players[0].extraSteps = 2;
  const jump = act(s, 'roll');
  assert.equal(jump.lastRoll.total, 12);
  assert.equal(jump.players[0].position, 11);
  assert.equal(jump.players[0].extraSteps, 5);
  s.players[0].skippedTurns = 1;
  const skipped = act(s, 'roll');
  assert.equal(skipped.players[0].extraSteps, 2);
  assert.equal(skipped.lastRoll, null);
});

test('连掷结束后才按整回合净收入统计大保底，期间不可申请', () => {
  let s = createGame({ seed: 3 });
  s.players[0].noGainStreak = 1;
  s = act(answer(act(s, 'roll')), 'continue');
  assert.equal(s.immediateChain, true);
  assert.equal(s.players[0].noGainStreak, 1);
  assert.equal(actionOptions(s).includes('safetyNet'), false);
  s.rngState = createGame({ seed: 2 }).rngState;
  s = act(act(s, 'roll'), 'continue'); // 06 → 11，净收入 +1
  assert.equal(s.turn, 1);
  assert.equal(s.players[0].noGainStreak, 0);
  assert.equal(s.bills.length, 1);
  assert.equal(ledger(s).filter(e => e.type === 'roll').length, 2);
  assert.equal(s.bills[0].complete, true);
  reconciled(s);
});

test('仅一名在场者绕回自己也应开始新回合，保留单人终局原状', () => {
  let s = createGame({ playerCount: 3, seed: 7 });
  s.players[1].retired = s.players[2].retired = true;
  s = act(act(s, 'roll'), 'continue');
  assert.equal(s.phase, 'roll');
  assert.equal(s.round, 2);
  assert.equal(s.immediateChain, false);
  assert.equal(act(s, 'roll').players[0].extraSteps, 0);
});

test('3 至 7 人首访，扣费后恢复并答对，题号答后公布，重报不重复入账', () => {
  for (let n = 3; n <= 7; n++) {
    const fresh = createGame({ playerCount: n, seed: 16 });
    const paid = act(fresh, 'roll'); // 3+6，09 号格
    assert.equal(paid.pending.purpose.amount, 2);
    assert.equal(paid.players[0].love, 3);
    const id = paid.pending.questionId;
    assert.ok(!JSON.stringify(project(paid, 1)).includes(id));
    const reply = answer(reload(paid));
    assert.deepEqual(answer(paid), reply);
    const dup = applyAction(reply, { type: 'answer', optionId: '0' });
    assert.ok(dup.error);
    assert.deepEqual(dup.state, reply);
    const final = act(reply, 'continue');
    assert.equal(final.actionSeq, 3);
    assert.equal(final.bills[0].complete, true);
    assert.deepEqual(ledger(final).map(e => e.type), ['roll', 'move', 'charge', 'question', 'reward']);
    assert.equal(ledger(final)[3].questionId, id);
    assert.equal(ledger(final)[4].delta, 2);
    assert.deepEqual(final.bills, project(final, 2).bills);
    assert.equal(fresh.players[0].love, 5);
    reconciled(final);
  }
});

test('同次跨起点与付费分开入账，答错无奖励，账单不吞净额为零的交易', () => {
  const s = createGame({ seed: 2 });
  s.players[0].position = 33; // 33 + 5 → 02
  const done = act(answer(act(s, 'roll'), false), 'continue');
  assert.deepEqual(ledger(done).filter(e => e.delta).map(e => e.delta), [1, -1]);
  assert.equal(done.players[0].love, 5);
  reconciled(done);
});

test('热血事件扣费、转移、归零救济按顺序保留全部中间落点', () => {
  const s = createGame({ seed: 10 });
  s.decks.events.unshift('EV-008');
  s.players[0].love = 1;
  const settled = act(s, 'roll');
  assert.equal(settled.players[0].position, 16);
  assert.deepEqual(ledger(settled).map(e => e.type), ['roll', 'move', 'event', 'charge', 'move', 'move', 'reward']);
  assert.deepEqual(ledger(settled).filter(e => e.type === 'move').map(e => e.to), [8, 29, 16]);
  assert.deepEqual(ledger(settled).filter(e => e.delta).map(e => e.delta), [-1, 3]);
  reconciled(settled);
});

test('转账与救济按实际余额入账，其他玩家也能核对收入', () => {
  const s = createGame({ seed: 16 });
  s.players[0].love = 1;
  Object.assign(s.facilities[9], { owner: 'p2', level: 'formal' });
  const done = act(s, 'roll');
  assert.deepEqual(ledger(done).filter(e => e.delta).map(e => [e.seat, e.delta]), [[0, -1], [2, 1], [0, 3]]);
  reconciled(done);
});

test('连续对局逐次核对每个座位的实付、转账、救济和最终余额，跨 80 张账单不串号', () => {
  let maxBills = 0;
  const types = new Set();
  for (let n = 3; n <= 7; n++) {
    let s = createGame({ playerCount: n, seed: 47, orderRoll: true });
    const seen = new Set();
    for (let i = 1; s.phase !== 'over' && i <= 1600; i++) {
      const q = s.pending;
      let next;
      if (!q) next = act(s, 'roll');
      else if (q.kind === 'info') next = act(s, 'continue');
      else if (q.kind === 'target') {
        next = act(s, 'target', { target: s.players.find(p => !p.retired && p.id !== q.actor).seat });
      } else if (q.kind === 'choice') next = act(s, 'choose', { optionId: i % 3 ? 'answer' : 'pay' });
      else if (q.kind === 'promote') next = act(s, 'promote', { tile: q.candidates[0] });
      else next = answer(s, i % 7 !== 0);
      assert.equal(next.actionSeq, i);
      const before = s.players.map(p => p.love);
      for (const e of ledger(next).filter(e => e.seq === i)) {
        types.add(e.type);
        assert.ok(!seen.has(e.id));
        seen.add(e.id);
        if (e.delta == null) continue;
        assert.equal(e.before, before[e.seat]);
        before[e.seat] += e.delta;
        assert.equal(e.after, before[e.seat]);
      }
      assert.deepEqual(before, next.players.map(p => p.love));
      reconciled(next);
      maxBills = Math.max(maxBills, next.bills.length);
      s = next;
    }
    assert.equal(s.phase, 'over');
    assert.equal(s.bills[0].complete, true);
  }
  for (const type of ['charge', 'reward', 'question', 'event', 'roll', 'move']) assert.ok(types.has(type));
  assert.equal(maxBills, 80);
});

test('连掷期间不可领取大保底或重复掷骰，非法操作不推进序号也不改账单', () => {
  let s = createGame({ seed: 3 });
  s.players[0].noGainStreak = 2;
  s = act(s, 'roll');
  const roll = applyAction(s, { type: 'roll' });
  assert.ok(roll.error);
  assert.deepEqual(roll.state, s);
  s = act(answer(s), 'continue');
  assert.equal(s.immediateChain, true);
  assert.equal(actionOptions(s).includes('safetyNet'), false);
  const attempt = applyAction(s, { type: 'safetyNet' });
  assert.ok(attempt.error);
  assert.deepEqual(attempt.state, s);
});
