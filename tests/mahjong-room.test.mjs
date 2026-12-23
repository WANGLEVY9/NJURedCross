/* 麻将 · 双模式 联机房间回归测试（真实 HTTP + SSE，无 mock）。 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { handleMahjongRequest } from '../lib/games/mahjong-room.js';

const PREFIX = '/api/games/mahjong/';
let server;
let base;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    void handleMahjongRequest(req, res, url, null).then((handled) => {
      if (!handled && !res.writableEnded && !res.destroyed) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"ok":false,"message":"route_not_found"}');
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
