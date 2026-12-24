import test from 'node:test';
import assert from 'node:assert/strict';

test('回合提示按可执行操作区分叠罚、质疑与直接抽牌', async () => {
  const { turnPrompt } = await import('../public/app/games/uno/hand-interaction.js');
  const view = { pendingDraw: 8, top: { kind: 'wild4' }, canChallenge: true, legal: ['a'] };
  assert.equal(turnPrompt(view), '质疑 / 叠+4 / 抽8张');
  assert.equal(turnPrompt({ ...view, legal: [] }), '质疑 / 抽8张');
  assert.equal(turnPrompt({ ...view, canChallenge: false, legal: [] }), '抽8张');
  assert.equal(turnPrompt({ pendingDraw: 4, top: { kind: 'draw2' }, legal: ['b'] }), '叠+2 / 抽4张');
});

test('回合提示覆盖无牌可出、喊 UNO、新牌待决和可出张数', async () => {
  const { turnPrompt } = await import('../public/app/games/uno/hand-interaction.js');
  const view = { selfHand: ['a', 'b'], legal: ['a', 'b'] };
  assert.equal(turnPrompt(view), '出牌前先喊 UNO');
  assert.equal(turnPrompt({ ...view, legal: [] }), '无牌可出，摸一张');
  assert.equal(turnPrompt({ ...view, selfSaidUno: true }), '轮到你 · 2 张可出');
  assert.equal(turnPrompt({ ...view, drewCard: 'a' }), '打出新牌或过');
});

test('牌桌动画跳过重复推送、切房、换局、选色中和漏帧', async () => {
  const { tableEvent } = await import('../public/app/games/uno/table-effects.js');
  const a = { roomId: 'r', round: 1, turn: 0, phase: 'playing', seats: [{ handCount: 3 }, { handCount: 2 }], top: { id: 'a' } };
  const b = { ...a, seats: [{ handCount: 2 }, { handCount: 2 }], secondTop: a.top, top: { id: 'b', kind: 'skip' } };
  assert.equal(tableEvent(a, b).label, '跳过下家');
  for (const patch of [{ roomId: 'q' }, { round: 2 }, { phase: 'choosing' }, { secondTop: { id: 'z' } }]) {
    assert.equal(tableEvent(a, { ...b, ...patch }), null);
  }
  assert.equal(tableEvent(b, { ...b }), null);
  assert.equal(tableEvent(null, a), null);
});

test('反转按在场人数提示，变色、叠罚和质疑按实际受罚席位反馈', async () => {
  const { tableEvent } = await import('../public/app/games/uno/table-effects.js');
  const a = { turn: 0, top: { id: 'a' }, seats: [{ handCount: 4 }, { handCount: 2 }, { handCount: 0, finished: true }] };
  const b = { ...a, turn: 1, currentColor: 'g', secondTop: a.top, top: { id: 'b', kind: 'reverse' },
    seats: [{ handCount: 3 }, ...a.seats.slice(1)] };
  assert.equal(tableEvent(a, b).label, '反转 · 再出一次');
  assert.equal(tableEvent(a, { ...b, top: { id: 'c', kind: 'wild' } }).label, '换成绿色');
  const penalty = { ...b, pendingDraw: 8, top: { id: 'd', kind: 'wild4' } };
  assert.equal(tableEvent(a, penalty).label, '绿色 · 待抽 8 张');
  const resolved = { ...penalty, pendingDraw: 0, seats: [{ handCount: 11 }, ...b.seats.slice(1)] };
  assert.deepEqual(tableEvent(penalty, resolved), { seat: 0, draws: 8, play: false, label: '罚摸 8 张' });
});
