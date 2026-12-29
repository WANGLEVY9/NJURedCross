/* global URL, fetch, AbortController, TextDecoder */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Buffer } from 'node:buffer';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { handleBoaiRequest } from '../lib/games/boai-room.mjs';
import { createGame, applyAction, actorSeat } from '../public/app/games/boai/engine.js';
import { QUESTION_BY_ID } from '../public/app/games/boai/data.js';
import { BoaiClient } from '../public/app/games/boai/online.js';

const server = http.createServer((req, res) => {
  void handleBoaiRequest(req, res, new URL(req.url, 'http://localhost'));
});
let root;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  root = `http://127.0.0.1:${server.address().port}/api/games/boai/rooms`;
});
after(async () => {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
});

function post(path, data) {
  return fetch(root + path, { method: 'POST', body: JSON.stringify(data) });
}
const join = (id, name) => post(`/${id}/join`, { name });
const submit = (who, type, args = {}) => post(`/${who.roomId}/action`, { ...who, type, ...args });
const leave = who => post(`/${who.roomId}/leave`, who);
const urlFor = (who, path) => `${root}/${who.roomId}/${path}?seat=${who.seat}&token=${who.token}`;
async function view(who, version = 0) {
  const res = await fetch(urlFor(who, 'state') + '&version=' + version);
  assert.equal(res.status, 200);
  return res.json();
}
async function openRoom(playerCount, occupied = playerCount) {
  const host = await (await post('', { name: '房主', playerCount })).json();
  const players = [host];
  for (let i = 1; i < occupied; i++) {
    players.push(await (await join(host.roomId, '同学' + i)).json());
  }
  return players;
}

// 确保服务端已收到请求头、尚未收完 JSON，再让后来的加入请求或开局动作先完成。
async function pendingJoin(id) {
  const entered = once(server, 'request');
  const req = http.request(root + '/' + id + '/join', { method: 'POST' });
  const responded = once(req, 'response');
  req.write('{"name":"');
  await entered;
  return async () => {
    req.end('后来者"}');
    const [res] = await responded;
    res.resume();
    return res.statusCode;
  };
}

test('3–7 人满房主动离席：空位原号补入，旧凭证失效，其他人可刷新回座', async () => {
  for (let n = 3; n <= 7; n++) {
    const [host, guest, next] = await openRoom(n);
    assert.equal((await leave(guest)).status, 200);
    assert.equal((await fetch(urlFor(guest, 'state'))).status, 403);
    if (n === 3) assert.equal((await submit(host, 'start')).status, 409);
    const beforeJoin = await view(host);
    assert.equal(beforeJoin.seats[guest.seat], null);
    const res = await join(host.roomId, '替补');
    assert.equal(res.status, 200);
    const replacement = await res.json();
    assert.equal(replacement.seat, guest.seat);
    assert.ok(replacement.token !== guest.token);
    assert.equal((await leave(guest)).status, 403);
    assert.equal((await view(next)).seats[guest.seat].name, '替补');
    assert.equal((await submit(host, 'start')).status, 200);
    const game = await view(replacement);
    assert.equal(game.state.players.length, n);
    assert.equal(game.state.players[game.seat].name, '替补');
    assert.equal((await join(host.roomId, '迟到者')).status, 409);
  }
});

test('满房离席可直接补位，刷新或短时掉线时保留原席', async () => {
  const [host, guest] = await openRoom(3);
  await firstFrame(guest);
  assert.equal((await join(host.roomId, '抢占')).status, 409);
  assert.equal((await firstFrame(guest)).seat, guest.seat);
  await leave(guest);
  assert.equal((await join(host.roomId, '替补')).status, 200);
});

test('断开推送后凭原座轮询可恢复在线，其他玩家也能看见', async () => {
  const [host, guest] = await openRoom(3);
  await firstFrame(guest);
  for (let i = 0; i < 40 && (await view(host)).seats[guest.seat].connected; i++) await delay(25);
  assert.equal((await view(host)).seats[guest.seat].connected, false);
  assert.equal((await view(guest)).seats[guest.seat].connected, true);
  assert.equal((await view(host)).seats[guest.seat].connected, true);
});

test('无连接房间两小时到期，过期后首次访问不能复活；有效轮询可续期', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const [active] = await openRoom(3);
  const [idle] = await openRoom(3);
  t.mock.timers.tick(2 * 60 * 60 * 1000 - 1);
  assert.equal((await view(active)).phase, 'lobby');
  assert.equal((await fetch(urlFor({ ...idle, token: '无效' }, 'state'))).status, 403);
  t.mock.timers.tick(1);
  assert.equal((await fetch(urlFor(idle, 'state'))).status, 404);
  assert.equal((await view(active)).phase, 'lobby');
});

test('大厅存在空位时，开局只让实际在座者参与，原凭证能控制各自的棋子', async () => {
  const [host, a, b, c, d] = await openRoom(5);
  await leave(host);
  await leave(c);
  assert.equal((await submit(a, 'start', { seed: 5 })).status, 200);
  const players = [a, b, d];
  for (const [i, who] of players.entries()) {
    const snapshot = await view(who);
    assert.equal(snapshot.state.players.length, 3);
    assert.equal(snapshot.seat, i);
    assert.equal(snapshot.hostSeat, 0);
    assert.equal(snapshot.state.you, 'p' + i);
    assert.equal(snapshot.state.players[i].name, '同学' + who.seat);
    const client = Object.assign(Object.create(BoaiClient.prototype), { session: who, onState() {} });
    client.apply(snapshot);
    assert.equal(client.view?.seat, i);
  }
  const actor = players[(await view(a)).state.turn];
  assert.equal((await submit(actor, 'roll')).status, 200);
  assert.equal((await view(actor)).myTurn, true);
});

test('并发抢最后一席：三个重叠请求只成功一个，不能超员', async () => {
  const [host] = await openRoom(7, 6);
  const first = await pendingJoin(host.roomId);
  const second = await pendingJoin(host.roomId);
  const fast = await join(host.roomId, '先完成');
  assert.deepEqual([fast.status, await first(), await second()], [200, 409, 409]);
  assert.equal((await view(host)).seats.length, 7);
});

test('加入过程中房主已开局，迟到请求不得新增席位', async () => {
  const [host] = await openRoom(4, 3);
  const finish = await pendingJoin(host.roomId);
  assert.equal((await submit(host, 'start')).status, 200);
  assert.equal(await finish(), 409);
  assert.equal((await view(host)).seats.length, 3);
});

async function firstFrame(who) {
  const controller = new AbortController();
  try {
    const res = await fetch(urlFor(who, 'events'), { signal: controller.signal });
    assert.equal(res.status, 200);
    const stream = res.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    while (!/\ndata: [^\n]+\n\n/.test(text)) {
      const { value, done } = await stream.read();
      assert.equal(done, false);
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text.match(/\ndata: ([^\n]+)/)[1]);
  } finally {
    controller.abort();
  }
}

const stamp = snapshot => ({ gameId: snapshot.gameId, actionSeq: snapshot.state.actionSeq });
test('首访已扣费时断开 SSE 并刷新，按原题答对，重复请求只扣一次、返还一次', async () => {
  const players = await openRoom(3);
  await submit(players[0], 'start', { seed: 5 });
  const start = await view(players[0]);
  const i = start.state.turn;
  const actor = players[i];
  const initial = start.state.players[i].love;
  const roll = { ...stamp(start), d1: 6, d2: 6, total: 12 };
  const results = await Promise.all([submit(actor, 'roll', roll), submit(actor, 'roll', roll)]);
  assert.equal(results.filter(r => r.ok).length, 1);
  const paid = await firstFrame(actor);
  assert.equal(paid.state.lastRoll.total, 4, '骰点以服务端为准');
  const purpose = paid.state.pending.purpose;
  assert.equal(purpose.type, 'facilityRefund');
  assert.equal(paid.state.players[i].love, initial - purpose.amount);
  assert.equal(paid.state.facilities[purpose.tile].totalVisits, 1);
  const rejoined = await firstFrame(actor);
  assert.deepEqual(rejoined.state, paid.state);
  const expected = applyAction(createGame({ playerCount: 3, seed: 5, orderRoll: true }), { type: 'roll' }).state;
  const q = QUESTION_BY_ID[expected.pending.questionId];
  assert.equal(paid.state.pending.body, q.question);
  const optionId = q.kind === 'single' ? String(q.answer.charCodeAt(0) - 65) : 'correct';
  const answer = { ...stamp(rejoined), optionId };
  assert.equal((await submit(actor, 'answer', answer)).status, 200);
  assert.equal((await submit(actor, 'answer', answer)).ok, false);
  const after = await view(actor);
  assert.equal(after.state.players[i].love, initial);
  assert.equal(after.state.facilities[purpose.tile].totalVisits, 1);
  assert.equal(after.state.log.filter(it => it.text.includes('作答「')).length, 1);
  assert.equal(after.state.pending.title, '回答正确');
  const bill = after.state.bills[0];
  assert.deepEqual(bill.events.filter(e => e.delta).map(e => [e.type, e.delta]), [
    ['charge', -purpose.amount], ['reward', purpose.amount],
  ]);
  assert.equal(bill.events.find(e => e.type === 'question').questionId, q.id);
  assert.equal(bill.before + bill.events.reduce((sum, e) => sum + (e.delta || 0), 0), bill.after);
  assert.deepEqual((await view(players[0])).state.bills, [bill]);
});

test('双点连动前拒绝上一掷的延迟重报，接受新操作', async () => {
  const players = await openRoom(3);
  await submit(players[0], 'start', { seed: 5 });
  const start = await view(players[0]);
  const actor = players[start.state.turn];
  assert.equal((await submit(actor, 'roll', stamp(start))).status, 200);
  const paid = await view(actor);
  await submit(actor, 'answer', { ...stamp(paid), optionId: '0' });
  await submit(actor, 'continue', stamp(await view(actor)));
  const extra = await view(actor);
  assert.equal(extra.state.immediateChain, true);
  assert.equal((await submit(actor, 'roll', stamp(start))).status, 409);
  assert.deepEqual((await view(actor)).state, extra.state);
  assert.equal((await submit(actor, 'roll', stamp(extra))).status, 200);
  const current = await view(actor, extra.version);
  assert.ok(current.state, '收到操作成功回执后立即轮询，应获取最新服务端结果');
  assert.equal(current.state.actionSeq, extra.state.actionSeq + 1);
});

test('新版房间拒绝无局号或无动作序号的连动请求，刷新保留原凭证', async () => {
  const players = await openRoom(3);
  const host = players[0];
  const before = await view(host);
  assert.equal(before.gameId, 0);
  await firstFrame(players[1]);
  for (let i = 0; i < 40 && (await view(host)).seats[1].connected; i++) await delay(25);
  await view(players[1]); // 服务端已收到推送关闭，再用同一凭证恢复轮询。
  assert.equal((await submit(host, 'start', { seed: 5, gameId: before.gameId })).status, 200);
  const actor = players[1];
  const start = await firstFrame(actor);
  assert.equal(start.myTurn, true);
  await submit(actor, 'roll', stamp(start));
  await submit(actor, 'answer', { ...stamp(await view(actor)), optionId: '0' });
  await submit(actor, 'continue', stamp(await view(actor)));
  const extra = await view(actor);
  assert.equal(extra.state.immediateChain, true);
  for (const incomplete of [{}, { gameId: extra.gameId }, { actionSeq: extra.state.actionSeq }]) {
    assert.equal((await submit(actor, 'roll', incomplete)).status, 409);
  }
  assert.deepEqual((await view(actor)).state, extra.state);
  assert.equal((await submit(actor, 'roll', stamp(extra))).status, 200);
});

function nextMove(s) {
  const q = s.pending;
  if (!q) return { type: 'roll' };
  if (q.kind === 'info') return { type: 'continue' };
  if (q.kind === 'target') return { type: 'target', target: s.players.find(p => !p.retired && p.id !== q.actor).seat };
  if (q.kind === 'choice') return { type: 'choose', optionId: 'answer' };
  if (q.kind === 'promote') return { type: 'promote', tile: q.candidates[0] };
  const answer = QUESTION_BY_ID[q.questionId].answer;
  return { type: 'answer', optionId: q.questionKind === 'single' ? String(answer.charCodeAt(0) - 65) : 'correct' };
}

test('同房同种子再来一局，首位与动作序号相同也不能复用上局请求', async t => {
  // 跑完整局，模拟每步耗时一秒，保持服务端限速开启。
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const players = await openRoom(3);
  const host = players[0];
  await submit(host, 'start', { seed: 5, gameId: 0 });
  const start = await view(host);
  let game = createGame({ playerCount: 3, orderRoll: true, seed: 5 });
  while (game.phase !== 'over' && game.actionSeq < 1000) {
    t.mock.timers.tick(1000);
    const move = nextMove(game);
    const res = await submit(players[actorSeat(game)], move.type, {
      ...move, gameId: start.gameId, actionSeq: game.actionSeq,
    });
    assert.equal((await res.json()).ok, true);
    const result = applyAction(game, move);
    assert.ifError(result.error);
    game = result.state;
  }
  const end = await view(host);
  assert.equal(end.phase, 'over');
  assert.deepEqual(end.state.bills, game.bills);
  assert.equal((await submit(host, 'rematch', { seed: 5 })).status, 409);
  assert.equal((await submit(host, 'rematch', { ...stamp(end), seed: 5 })).status, 200);
  const again = await view(host);
  assert.notEqual(again.gameId, start.gameId);
  assert.equal(again.state.actionSeq, start.state.actionSeq);
  assert.equal(again.state.turn, start.state.turn);
  const first = players[again.state.turn];
  assert.equal((await submit(first, 'roll', stamp(start))).status, 409);
  assert.deepEqual((await view(first)).state.bills, []);
  assert.equal((await submit(first, 'roll', stamp(again))).status, 200);
});

test('联机客户端携带服务器的局号和动作序号，聊天不改变操作依据', async () => {
  const sent = [];
  const client = Object.assign(Object.create(BoaiClient.prototype), {
    session: { roomId: 'DEMO', seat: 2 },
    view: { gameId: '局一', state: { actionSeq: 9 } },
    request: async (_, body) => { sent.push(body); },
  });
  await client.sendChat('准备好');
  await client.action('roll');
  assert.equal(sent[1].gameId, '局一');
  assert.equal(sent[1].actionSeq, 9);
});

test('大厅推送掉线时不能带离线玩家开局，恢复轮询后即可开始', async () => {
  const [host, guest] = await openRoom(3);
  await firstFrame(guest);
  for (let i = 0; i < 40 && (await view(host)).seats[guest.seat].connected; i++) await delay(25);
  assert.equal((await view(host)).canStart, false);
  assert.equal((await submit(host, 'start')).status, 409);
  await view(guest);
  assert.equal((await view(host)).canStart, true);
  assert.equal((await submit(host, 'start')).status, 200);
  const left = await (await leave(guest)).json();
  assert.equal(left.keepSeat, true);
  assert.equal((await view(host)).seats[guest.seat].connected, false);
  assert.equal((await view(guest)).phase, 'playing');
});

test('仅轮询的大堂保留短断线，超过 30 秒腾位并交回房主，已开局始终保留旧凭证', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const [host, a, b] = await openRoom(3);
  t.mock.timers.tick(29999);
  assert.equal((await join(host.roomId, '抢位')).status, 409);
  await view(a);
  await view(b);
  t.mock.timers.tick(1);
  const replacement = await (await join(host.roomId, '新玩家')).json();
  assert.equal(replacement.seat, host.seat);
  assert.equal((await view(a)).hostSeat, a.seat);
  assert.equal((await fetch(urlFor(host, 'state'))).status, 403);
  const started = await (await submit(a, 'start')).json();
  assert.equal(started.version, (await view(b)).version);
  t.mock.timers.tick(60000);
  assert.equal((await view(a)).seats[b.seat].connected, false);
  assert.equal((await join(host.roomId, '开局替补')).status, 409);
  assert.equal((await view(b)).phase, 'playing');
  assert.equal((await view(a)).seats[b.seat].connected, true);
});

test('最后一位主动离开大厅会立即关闭空房间', async () => {
  const [host] = await openRoom(3, 1);
  assert.equal((await (await leave(host)).json()).keepSeat, false);
  assert.equal((await join(host.roomId, '后来者')).status, 404);
});

test('中文昵称跨请求分片也能完整显示，正文大小按字节检查', async () => {
  const [host] = await openRoom(3, 1);
  const bytes = Buffer.from('{"name":"小红同学"}');
  const entered = once(server, 'request');
  const req = http.request(root + '/' + host.roomId + '/join', { method: 'POST' });
  const response = once(req, 'response');
  req.write(bytes.subarray(0, 10));
  await entered;
  req.end(bytes.subarray(10));
  const [res] = await response;
  res.resume();
  assert.equal(res.statusCode, 200);
  assert.equal((await view(host)).seats[1].name, '小红同学');
  assert.equal((await join(host.roomId, '中'.repeat(2800))).status, 400);
});

test('回包丢失时房间和座位只分配一次，聊天重发不重复，离席使入座回执失效', async () => {
  const endpoint = root;
  async function send(path, body, expected = 200) {
    const res = await fetch(endpoint + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal(res.status, expected);
    return res.json();
  }
  const recover = async (id, expected = 200) => {
    const res = await fetch(endpoint, { headers: { 'X-Room-Admission': id } });
    assert.equal(res.status, expected);
    assert.match(res.headers.get('cache-control'), /no-store/);
    return res.json();
  };
  const create = { deliveryId: '7f'.repeat(16), name: '同学', playerCount: 4 };
  assert.deepEqual(await recover(create.deliveryId), { ok: true, found: false });
  const [host, retry] = await Promise.all([send('', create), send('', create)]);
  assert.deepEqual(host, retry);
  assert.deepEqual(await recover(create.deliveryId), host);
  await send('', { ...create, name: '改名' }, 409);
  const joinPath = '/' + host.roomId + '/join';
  const guest = { deliveryId: '8a'.repeat(16), name: '同学' };
  const [person, copy] = await Promise.all([send(joinPath, guest), send(joinPath, guest)]);
  assert.equal(person.seat, 1);
  assert.deepEqual(person, copy);
  assert.deepEqual(await recover(guest.deliveryId), person);
  const other = await send(joinPath, { ...guest, deliveryId: '91'.repeat(16) });
  assert.equal(other.seat, 2);
  assert.notEqual(person.token, other.token);
  const auth = { seat: person.seat, token: person.token };
  const action = '/' + host.roomId + '/action';
  const message = { ...auth, type: 'chat', text: '会合', deliveryId: 'ab'.repeat(16) };
  await send(action, message);
  await send(action, message);
  await send(action, { ...message, text: '更改内容' }, 409);
  await send(action, { ...message, deliveryId: 'invalid' }, 400);
  const view = await (await fetch(endpoint + '/' + host.roomId + '/state?seat=0&token=' + host.token)).json();
  assert.deepEqual(view.messages.map(m => m.text), ['会合']);
  for (const id of [create.deliveryId, guest.deliveryId, message.deliveryId]) assert.ok(!JSON.stringify(view).includes(id));
  await send('/' + host.roomId + '/leave', auth);
  assert.deepEqual(await recover(guest.deliveryId), { ok: true, found: false });
});

test('建房回包截断后按回执只读恢复，游戏动作不会自动重发', async t => {
  for (const [key, value] of Object.entries({
    window: { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
    location: new URL(root),
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  const calls = [];
  const client = new BoaiClient({ transport: { async request(path, options) {
    calls.push([path, options]);
    if (options.method === 'POST') throw Object.assign(new Error('截断'), { code: 'incomplete_response' });
    return { ok: true, roomId: 'ABCD', seat: 0, token: 'synthetic' };
  } } });
  assert.equal((await client.create('合成玩家', 3)).seat, 0);
  assert.deepEqual(calls.map(([, opts]) => opts.method), ['POST', 'GET']);
  const id = calls[0][1].body.deliveryId;
  assert.match(id, /^[a-f0-9]{32}$/);
  assert.equal(calls[1][0], '/api/games/boai/rooms');
  assert.equal(calls[1][1].headers['X-Room-Admission'], id);
  await assert.rejects(client.request('rooms/ABCD/action', { type: 'roll' }), /截断/);
  assert.equal(calls.length, 3);
});
