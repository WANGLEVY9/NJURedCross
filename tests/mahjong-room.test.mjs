/* 麻将 · 双模式 联机房间回归测试（真实 HTTP + SSE，无 mock）。 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createObserver } from '../lib/observability.js';
import { handleMahjongRequest } from '../lib/games/mahjong-room.js';

const PREFIX = '/api/games/mahjong/';
const traces = [];
const observer = createObserver({ sink: record => traces.push(record) });
let server;
let base;

before(async () => {
  server = http.createServer((req, res) => observer.http(req, res, () => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    void handleMahjongRequest(req, res, url, null).then((handled) => {
      if (!handled && !res.writableEnded && !res.destroyed) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"ok":false,"message":"route_not_found"}');
      }
    }).catch(() => { if (!res.writableEnded) res.destroy(); });
  }));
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
const creds = (d) => `seat=${d.seat}&token=${encodeURIComponent(d.token)}`;

async function openRoom(mode = 'tuodao') {
  const host = await post(`${PREFIX}rooms`, { name: '房主', mode });
  const id = host.data.roomId;
  const guests = [];
  for (let i = 1; i < 4; i += 1) {
    guests.push((await post(`${PREFIX}rooms/${id}/join`, { name: `玩家${i + 1}` })).data);
  }
  return { id, host: host.data, guests, all: [host.data, ...guests], mode };
}

test('创建房间：4 位房间码、模式随房间锁定、默认推倒胡', async () => {
  const a = await post(`${PREFIX}rooms`, { name: '金大夫', mode: 'xuecan' });
  assert.equal(a.status, 200);
  assert.match(a.data.roomId, /^[A-Z2-9]{4}$/);
  assert.equal(a.data.seat, 0);
  assert.equal(a.data.mode, 'xuecan');
  assert.ok(a.data.token.length >= 12);
  const d = await post(`${PREFIX}rooms`, { name: '默认' });
  assert.equal(d.data.mode, 'tuodao');
});

test('加入后所有人看到同一模式，满 4 人止', async () => {
  const room = await openRoom('xuecan');
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.guests[0])}`);
  assert.equal(st.status, 200);
  assert.equal(st.data.phase, 'lobby');
  assert.equal(st.data.mode, 'xuecan');
  assert.equal(st.data.seats.length, 4);
  assert.equal(st.data.canStart, false, '客人不能开局');
  const over = await post(`${PREFIX}rooms/${room.id}/join`, { name: '第5人' });
  assert.equal(over.status, 409, '满 4 人不能加入');
});

test('仅房主可开局，开局后下发隐藏手牌的投影', async () => {
  const room = await openRoom('tuodao');
  const bad = await post(`${PREFIX}rooms/${room.id}/action`, { ...room.guests[0], type: 'start', seed: 1 });
  assert.equal(bad.status, 403);
  const start = await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start', seed: 9 });
  assert.equal(start.status, 200);
  const hostView = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  assert.equal(hostView.data.phase, 'playing');
  assert.equal(hostView.data.state.mode, 'tuodao');
  assert.equal(hostView.data.state.wall.length, 0, '牌墙不下发');
  assert.ok(hostView.data.state.wallCount > 0);
  assert.ok(hostView.data.state.players[0].hand.length > 0, '本人手牌可见');
  assert.equal(hostView.data.state.players[1].hand.length, 0, '他人手牌隐藏');
  const guestView = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.guests[0])}`);
  assert.ok(guestView.data.state.players[1].hand.length > 0, '客人看自己手牌');
  assert.equal(guestView.data.state.players[0].hand.length, 0, '客人看不到房主手牌');
});

test('血战房间：开局进入定缺，服务端按 actorSeat 校验轮次', async () => {
  const room = await openRoom('xuecan');
  await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start', seed: 5 });
  const v0 = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  assert.equal(v0.data.state.pending.kind, 'missing');
  assert.equal(v0.data.myTurn, true, '房主先定缺');
  const g1 = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.guests[0])}`);
  assert.equal(g1.data.myTurn, false, '非定缺者不能操作');
  const wrong = await post(`${PREFIX}rooms/${room.id}/action`, { ...room.guests[0], type: 'missing', suit: 'm' });
  assert.equal(wrong.status, 403);
  for (const seatData of room.all) {
    const r = await post(`${PREFIX}rooms/${room.id}/action`, { ...seatData, type: 'missing', suit: 'm' });
    assert.equal(r.status, 200);
  }
  const done = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  assert.equal(done.data.state.pending, null, '四人定缺后进入摸打');
  assert.deepEqual(done.data.state.players.map((p) => p.missing), ['m', '已定缺', '已定缺', '已定缺']);
});

test('动作提交后状态码递增，SSE 端点可用', async () => {
  const room = await openRoom('tuodao');
  await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start', seed: 3 });
  const a = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  const my = a.data.state.players[0].hand[0];
  const act = await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'discard', tile: my });
  assert.equal(act.status, 200);
  await new Promise((resolve) => setTimeout(resolve, 150));
  const b = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  assert.ok(b.data.version > a.data.version, '广播后版本号递增');

  const controller = new AbortController();
  const res = await fetch(`${base}${PREFIX}rooms/${room.id}/events?${creds(room.host)}`, { signal: controller.signal });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  controller.abort();
});

test('非法房间与凭证拒绝', async () => {
  const r = await get(`${PREFIX}rooms/ZZZZ/state?seat=0&token=x`);
  assert.equal(r.status, 404);
  const room = await openRoom('tuodao');
  const bad = await get(`${PREFIX}rooms/${room.id}/state?seat=0&token=wrong`);
  assert.equal(bad.status, 403);
  const nf = await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'no_such_action' });
  assert.equal(nf.status, 409, '未知动作在牌局回合校验阶段被拒绝');
});

async function interruptStream(room, session) {
  const path = `${PREFIX}rooms/${room.id}`;
  const stream = await fetch(`${base}${path}/events?${creds(session)}`);
  const requestId = stream.headers.get('X-Request-ID');
  const reader = stream.body.getReader();
  let first = '';
  try {
    while (!first.includes('event: state')) {
      const chunk = await reader.read();
      assert.equal(chunk.done, false);
      first += new TextDecoder().decode(chunk.value);
    }
  } finally {
    await reader.cancel();
  }
  for (let i = 0; i < 100; i++) {
    const view = (await get(`${path}/state?${creds(room.host)}`)).data;
    if (!view.seats[session.seat].connected) return { first, requestId };
    await delay(10);
  }
  assert.fail('未能观察到最后一条推送连接断开');
}

test('推送短暂中断保留大厅座位，轮询可原位重连，首帧关联 HTTP 请求', async () => {
  const room = await openRoom();
  const path = `${PREFIX}rooms/${room.id}`;
  const guest = room.guests[0];
  const { first, requestId } = await interruptStream(room, guest);
  await delay(150);
  assert.equal((await post(path + '/join', { name: '替补' })).status, 409);
  assert.equal((await post(path + '/action', { ...room.host, type: 'start' })).status, 409);
  const back = await get(`${path}/state?${creds(guest)}&live=1`);
  assert.equal(back.status, 200);
  assert.equal(back.data.seats[guest.seat].connected, true);
  assert.equal((await post(path + '/action', { ...room.host, type: 'start' })).status, 200);
  assert.equal((await post(path + '/join', { name: '迟到' })).status, 409);
  assert.ok(requestId);
  assert.ok(first.includes('id: ' + requestId + '\nevent: state'));
  const record = traces.find(r => r.requestId === requestId);
  assert.equal(record.aborted, true);
  assert.ok(!record.route.includes(room.id) && !record.route.includes('?'));
  assert.ok(!JSON.stringify(record).includes(guest.token));
});

test('大厅断开 30 秒后才允许补位，并发加入只有一人能拿到空席', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const room = await openRoom();
  const path = `${PREFIX}rooms/${room.id}`;
  const guest = room.guests[1];
  await interruptStream(room, guest);
  now += 29_999;
  assert.equal((await post(path + '/join', { name: '稍早' })).status, 409);
  for (const member of room.all.filter(s => s !== guest)) {
    assert.equal((await get(`${path}/state?${creds(member)}&live=1`)).status, 200);
  }
  now += 1;
  const attempts = await Promise.all(['甲', '乙', '丙'].map(name => post(path + '/join', { name })));
  assert.deepEqual(attempts.map(r => r.status).sort(), [200, 409, 409]);
  const replacement = attempts.find(r => r.status === 200).data;
  assert.equal(replacement.seat, guest.seat);
  assert.notEqual(replacement.token, guest.token);
  assert.equal((await get(`${path}/state?${creds(guest)}&live=1`)).status, 403);
});

test('房主刷新期间保留席位，大厅主动离席后凭证即失效，房主交接和补位不等待超时', async () => {
  const room = await openRoom();
  const path = `${PREFIX}rooms/${room.id}`;
  await interruptStream(room, room.host);
  assert.equal((await post(path + '/join', { name: '替补' })).status, 409);
  const back = await get(`${path}/state?${creds(room.host)}&live=1`);
  assert.equal(back.data.hostSeat, room.host.seat);
  assert.equal((await post(path + '/leave', room.host)).data.keepSeat, false);
  assert.equal((await get(`${path}/state?${creds(room.host)}&live=1`)).status, 403);
  const joined = await post(path + '/join', { name: '替补' });
  assert.equal(joined.status, 200);
  assert.equal(joined.data.seat, room.host.seat);
  assert.equal((await get(`${path}/state?${creds(joined.data)}`)).data.hostSeat, room.guests[0].seat);
});

test('最后一人在大厅明确离席后立即关闭房间，连续开关房间不会耗尽名额', async () => {
  for (let index = 0; index < 55; index++) {
    const { data: host, status } = await post(PREFIX + 'rooms', { name: '同学' });
    assert.equal(status, 200, '第 ' + (index + 1) + ' 次创建');
    const path = PREFIX + 'rooms/' + host.roomId;
    assert.equal((await post(path + '/leave', host)).data.keepSeat, false);
    assert.equal((await post(path + '/join', { name: '后来者' })).status, 404);
  }
});

test('大厅原房主主动离席时无人在线，第一位凭原座回来的玩家可以接管', async () => {
  const room = await openRoom();
  const path = PREFIX + 'rooms/' + room.id;
  for (const guest of room.guests) await interruptStream(room, guest);
  const version = (await get(path + '/state?' + creds(room.host))).data.version;
  await post(path + '/leave', room.host);
  const returning = room.guests[2];
  const back = await get(path + '/state?' + creds(returning) + '&live=1&version=' + version);
  assert.equal(back.data.hostSeat, returning.seat);
  assert.equal(back.data.seats[returning.seat].isHost, true);
  assert.equal((await post(path + '/join', { name: '新人' })).data.seat, room.host.seat);
  assert.equal((await get(path + '/state?' + creds(returning))).data.hostSeat, returning.seat);
});

test('原座 live 轮询保持房间，过期或无效凭证不能让空闲房间复活', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const create = async () => (await post(PREFIX + 'rooms', { name:'临时房主' })).data;
  const active = await create(), idle = await create();
  const state = who => PREFIX + 'rooms/' + who.roomId + '/state?' + creds(who);
  now += 7200000 - 1;
  assert.equal((await get(state(active) + '&live=1')).status, 200);
  assert.equal((await get(state({ ...idle, token:'invalid' }) + '&live=1')).status, 403);
  assert.equal((await get(state(idle))).status, 200);
  now += 1;
  assert.equal((await get(state(idle) + '&live=1')).status, 404);
  assert.equal((await get(state(active) + '&live=1')).status, 200);
  now += 7199999;
  assert.equal((await get(state(active))).status, 200);
  now++;
  assert.equal((await get(state(active))).status, 404);
});

test('满额时先回收确已过期的房间，活跃席位和容量上限保持有效', async t => {
  // 前面有用虚拟时钟模拟断线和恢复的测试，跨过那些时钟后单独考察容量。
  let now = Date.now() + 24 * 60 * 60 * 1000;
  t.mock.method(Date, 'now', () => now);
  const create = () => post(PREFIX + 'rooms', { name:'测试大厅' });
  let active;
  for (let i = 0; i < 48; i++) {
    const result = await create();
    assert.equal(result.status, 200);
    active = result.data;
  }
  assert.equal((await create()).status, 429);
  now += 7199999;
  const path = PREFIX + 'rooms/' + active.roomId + '/state?' + creds(active) + '&live=1';
  assert.equal((await get(path)).status, 200);
  now++;
  assert.equal((await create()).status, 200);
  assert.equal((await get(path)).status, 200);
});

test('回包丢失时房间和座位只分配一次，聊天重发不重复，离席使入座回执失效', async () => {
  const endpoint = base + '/api/games/mahjong/rooms';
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
