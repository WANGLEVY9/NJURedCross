/* global AbortController, TextDecoder, URL, fetch */
/* 博爱之城 · 联机房间回归测试（真实 HTTP + SSE，无 mock）。 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { handleBoaiRequest } from '../lib/games/boai-room.mjs';

const PREFIX = '/api/games/boai/';
let server;
let base;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    void handleBoaiRequest(req, res, url, null).then((handled) => {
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

async function openRoom(count = 3) {
  const host = await post(`${PREFIX}rooms`, { name: '房主', playerCount: count });
  const id = host.data.roomId;
  const guests = [];
  for (let i = 1; i < count; i += 1) {
    guests.push((await post(`${PREFIX}rooms/${id}/join`, { name: `玩家${i + 1}` })).data);
  }
  return { id, host: host.data, guests, all: [host.data, ...guests] };
}

test('创建房间：4 位房间码、人数钳制 3–7', async () => {
  const a = await post(`${PREFIX}rooms`, { name: '金大夫', playerCount: 5 });
  assert.equal(a.status, 200);
  assert.match(a.data.roomId, /^[A-Z2-9]{4}$/);
  assert.equal(a.data.seat, 0);
  assert.ok(a.data.token.length >= 12);
  assert.equal(a.data.playerCount, 5);
  const low = await post(`${PREFIX}rooms`, { playerCount: 1 });
  assert.equal(low.data.playerCount, 3);
  const high = await post(`${PREFIX}rooms`, { playerCount: 99 });
  assert.equal(high.data.playerCount, 7);
});

test('加入与大厅权限：仅房主可开始、改人数', async () => {
  const room = await openRoom(3);
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.guests[0])}`);
  assert.equal(st.status, 200);
  assert.equal(st.data.phase, 'lobby');
  assert.equal(st.data.seats.length, 3);
  assert.equal(st.data.canStart, false);
  assert.equal(st.data.canSetPlayerCount, false);
  assert.equal((await get(`${PREFIX}rooms/${room.id}/state?seat=1&token=wrong`)).status, 403);
  assert.equal((await post(`${PREFIX}rooms/ZZZZ/join`, { name: 'x' })).status, 404);
  assert.equal((await post(`${PREFIX}rooms/${room.id}/action`, { ...room.guests[0], type: 'start' })).status, 403);
  assert.equal((await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start', seed: 7 })).status, 200);
});

test('开局投影：不下发答案、牌堆与 RNG', async () => {
  const room = await openRoom(3);
  await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start', seed: 11 });
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  assert.equal(st.data.phase, 'playing');
  assert.equal(st.data.state.players.length, 3);
  assert.equal(st.data.state.decks, undefined);
  assert.equal(st.data.state.rngState, undefined);
  assert.equal(st.data.state.pending?.answer, undefined);
  // BOAI-07 起开局排序掷骰会决定先手，故 myTurn 与 state.turn 一致而非恒为房主。
  assert.equal(st.data.myTurn, st.data.state.turn === 0);
  assert.ok(Array.isArray(st.data.state.orderResult));
  assert.equal(st.data.state.orderResult.length, 3);
});

test('动作归属校验 + 服务端权威掷骰', async () => {
  const room = await openRoom(3);
  await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start', seed: 13 });
  // BOAI-07：先手由开局排序掷骰决定，按 state.turn 取当前行动席位。
  const first = (await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`)).data.state.turn;
  const actor = room.all.find((c) => c.seat === first);
  const other = room.all.find((c) => c.seat !== first);
  const wrong = await post(`${PREFIX}rooms/${room.id}/action`, { ...other, type: 'roll' });
  assert.equal(wrong.status, 403);
  assert.match(wrong.data.message, /不是你的回合/);
  const right = await post(`${PREFIX}rooms/${room.id}/action`, { ...actor, type: 'roll' });
  assert.equal(right.status, 200);
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(actor)}`);
  assert.ok(st.data.state.lastRoll?.total >= 2);
  assert.ok(st.data.state.players[first].position > 0 || st.data.state.pending);
});

test('SSE 首帧为 state 事件，携带房间投影', async () => {
  const room = await openRoom(3);
  const controller = new AbortController();
  const response = await fetch(`${base}${PREFIX}rooms/${room.id}/events?${creds(room.host)}`, { signal: controller.signal });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const reader = response.body.getReader();
  const { value } = await reader.read();
  const text = new TextDecoder().decode(value);
  assert.match(text, /event: state/);
  assert.match(text, /"roomId"/);
  controller.abort();
  try { await reader.cancel(); } catch { /* 已取消 */ }
});

test('聊天广播与未匹配路由 404', async () => {
  const room = await openRoom(3);
  const sent = await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'chat', text: '大家好' });
  assert.equal(sent.status, 200);
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.guests[0])}`);
  assert.equal(st.data.messages.at(-1).text, '大家好');
  const missing = await get(`${PREFIX}nope`);
  assert.equal(missing.status, 404);
});
