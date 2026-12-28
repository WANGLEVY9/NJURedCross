/* 麻将 · 双模式 —— 测试报告 11 项问题的定点回归测试。 */
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createGame, applyAction, canWin, project,
} from '../public/app/games/mahjong/engine.js';
import { tileSortKey } from '../public/app/games/mahjong/data.js';
import { handleMahjongRequest } from '../lib/games/mahjong-room.js';

const run = (state, action) => {
  const result = applyAction(state, action);
  assert.equal(result.error, null, `动作失败：${result.error}`);
  return result.state;
};

/* ------------------------------ 引擎 ------------------------------ */

test('MJ01 排序键：同花色数字有序，数牌先于字牌', () => {
  assert.ok(tileSortKey('1m') < tileSortKey('2m'));
  assert.ok(tileSortKey('8s') < tileSortKey('9s'));
  assert.ok(tileSortKey('9m') < tileSortKey('1p'));
  assert.ok(tileSortKey('9s') < tileSortKey('E'));
});

test('MJ01 同一合法牌型任意排列均可胡（固定种子置乱 100 次）', () => {
  const state = createGame({ mode: 'tuodao', seed: 1 });
  const base = ['1m', '2m', '3m', '4m', '5m', '6m', '1p', '2p', '3p', '4s', '5s', '6s', 'E', 'E'];
  state.players[0].hand = base.slice();
  assert.equal(canWin(state, 0), true, '正序应可胡');
  let seed = 20261121;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 100; i += 1) {
    const hand = base.slice();
    for (let j = hand.length - 1; j > 0; j -= 1) {
      const k = Math.floor(rand() * (j + 1));
      [hand[j], hand[k]] = [hand[k], hand[j]];
    }
    state.players[0].hand = hand;
    assert.equal(canWin(state, 0), true, `第 ${i + 1} 次置乱被漏判`);
  }
});

test('MJ02 投影不下发 rngState，房员无法反推种子重建牌局', () => {
  const state = createGame({ mode: 'tuodao', seed: 712839 });
  const view = project(state, 1);
  assert.equal(view.rngState, null, 'rngState 不得进入客户端投影');
  assert.equal(JSON.stringify(view).includes('712839'), false);
  assert.deepEqual(view.players[0].hand, [], '他人手牌仍隐藏');
  assert.equal(view.wallCount, state.wall.length, '只下发牌墙数量');
});

test('MJ03 碰牌不得抢在尚未询问的胡牌响应之前结算', () => {
  let state = createGame({ mode: 'tuodao', seed: 2 });
  state.players[0].hand = ['5m', '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '1s', '2s', '3s', 'E'];
  state.players[1].hand = ['5m', '5m', '1p', '1p', '1p', '2p', '2p', '2p', '3p', '3p', '3p', '4p', '4p'];
  state.players[3].hand = ['3m', '4m', '1s', '2s', '3s', '1p', '2p', '3p', '6p', '7p', '8p', '9p', '9p'];
  state.turn = 0; state.drew = true; state.pending = null;
  assert.equal(canWin(state, 1, '5m'), true, '1 号位可胡 5m');
  assert.equal(canWin(state, 3, '5m'), true, '3 号位可胡 5m');
  state = run(state, { type: 'discard', tile: '5m' });
  assert.equal(state.pending.stage, 'hu');
  assert.equal(state.pending.actor, 1);
  // 1 号位放弃胡、选择碰：应先继续询问 3 号位的胡，碰暂存。
  state = run(state, { type: 'claim', choice: 'peng' });
  assert.equal(state.pending.actor, 3, '应先询问 3 号位胡牌');
  assert.equal(state.pending.stage, 'hu');
  assert.equal(state.players[1].melds.length, 0, '碰不得提前结算');
  state = run(state, { type: 'claim', choice: 'hu' });
  assert.equal(state.result.seat, 3, '3 号位应能胡到这张牌');
  assert.equal(state.players[1].melds.length, 0);
});

/**
 * MJ03 复测：B 可胡可吃、C 可碰。B 在胡牌提示中点「吃」后，
 * 必须先询问 C 的碰；C 碰则 B 的吃作废，C 过则 B 的吃自动兑现。
 */
function chiVsPengScene(seed) {
  let state = createGame({ mode: 'tuodao', seed });
  state.players[0].hand = ['5m', '1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '1s', '2s', '3s', 'E'];
  state.players[1].hand = ['4m', '6m', '1p', '1p', '1p', '2p', '2p', '2p', '3p', '3p', '3p', '4p', '4p'];
  state.players[2].hand = ['5m', '5m', '1s', '2s', '3s', '4s', '5s', '6s', '7s', '8s', '9s', '1p', '2p'];
  state.players[3].hand = ['1p', '2p', '3p', '4p', '5p', '6p', '7p', '8p', '9p', '1s', '2s', '3s', 'E'];
  state.turn = 0; state.drew = true; state.pending = null;
  assert.equal(canWin(state, 1, '5m'), true);
  assert.equal(canWin(state, 2, '5m'), false, '2 号位只能碰不能胡');
  state = run(state, { type: 'discard', tile: '5m' });
  assert.equal(state.pending.stage, 'hu');
  assert.equal(state.pending.actor, 1);
  assert.deepEqual(state.pending.claimOrder, [2, 1], '碰应排在吃之前');
  return run(state, { type: 'claim', choice: 'chi' });
}

test('MJ03 复测：暂存的吃不得越过尚未响应的碰', () => {
  let state = chiVsPengScene(21);
  assert.equal(state.pending.stage, 'claim');
  assert.equal(state.pending.actor, 2, '应先询问 2 号位碰牌');
  assert.equal(state.players[1].melds.length, 0, '1 号位的吃不得提前结算');
  state = run(state, { type: 'claim', choice: 'peng' });
  assert.equal(state.players[2].melds.length, 1, '2 号位应能碰牌');
  assert.equal(state.players[2].melds[0].type, 'peng');
  assert.equal(state.players[1].melds.length, 0, '碰完成后暂存的吃作废');
});

test('MJ03 复测：碰牌者过牌后，暂存的吃自动兑现', () => {
  const state = chiVsPengScene(22);
  assert.equal(state.pending.actor, 2);
  const settled = run(state, { type: 'claim', choice: 'pass' });
  assert.equal(settled.players[1].melds.length, 1, '轮到 1 号位时应自动兑现吃');
  assert.equal(settled.players[1].melds[0].type, 'chi');
});

test('MJ04 七小对自摸计入七对番（不重复追加 winTile）', () => {
  let state = createGame({ mode: 'tuodao', seed: 3 });
  state.players[0].hand = ['1m', '1m', '2m', '2m', '3m', '3m', '4p', '4p', '5p', '5p', '6p', '6p', '7p', '7p'];
  state.drew = true; state.lastDrawn = { seat: 0, tile: '7p' };
  state = run(state, { type: 'hu', seat: 0 });
  assert.ok(state.result.fans.some((f) => f.id === 'qixiaodui'), `番种：${state.result.fans.map((f) => f.id).join(',')}`);

  let blood = createGame({ mode: 'xuecan', seed: 4 });
  blood.pending = null;
  blood.players[0].missing = 's';
  blood.players[0].hand = ['1m', '1m', '2m', '2m', '3m', '3m', '4p', '4p', '5p', '5p', '6p', '6p', '7p', '7p'];
  blood.drew = true; blood.lastDrawn = { seat: 0, tile: '7p' };
  blood = run(blood, { type: 'hu', seat: 0 });
  assert.ok(blood.result.fans.some((f) => f.id === 'qidui'), `血战番种：${blood.result.fans.map((f) => f.id).join(',')}`);
});

test('MJ05 碰碰胡（对对胡）计入对应番种', () => {
  for (const [mode, seed, id] of [['tuodao', 5, 'pengpeng'], ['xuecan', 6, 'pengpeng']]) {
    let state = createGame({ mode, seed });
    state.pending = null;
    state.players[0].missing = 's';
    state.players[0].hand = ['1m', '1m', '1m', '2m', '2m', '2m', '3p', '3p', '3p', '4p', '4p', '4p', '5p', '5p'];
    state.drew = true; state.lastDrawn = { seat: 0, tile: '5p' };
    state = run(state, { type: 'hu', seat: 0 });
    assert.ok(state.result.fans.some((f) => f.id === id), `${mode} 番种：${state.result.fans.map((f) => f.id).join(',')}`);
  }
});

test('MJ07 定缺公共日志不暴露具体花色', () => {
  let state = createGame({ mode: 'xuecan', seed: 7 });
  state = run(state, { type: 'missing', suit: 'p' });
  const other = project(state, 1);
  // 开局提示「选择万/条/筒」是公开选项说明；只检查玩家实际定缺那条。
  const lines = other.log.filter((entry) => entry.text.includes('定缺'));
  const line = lines[lines.length - 1];
  assert.ok(line && line.text.includes('已定缺'), `应有定缺结果日志：${line?.text}`);
  assert.equal(line.text.includes('筒'), false, `日志泄漏缺门：${line.text}`);
  assert.equal(other.players[0].missing, '已定缺');
});

test('规则口径：血战退桌玩家不再参与后续自摸结算', () => {
  let state = createGame({ mode: 'xuecan', seed: 8 });
  state.pending = null;
  state.players.forEach((p) => { p.missing = 's'; });
  state.players[0].won = true;
  state.players[0].score = 100;
  state.players[1].hand = ['1m', '1m', '2m', '2m', '3m', '3m', '4p', '4p', '5p', '5p', '6p', '6p', '7p', '7p'];
  state.turn = 1; state.drew = true; state.lastDrawn = { seat: 1, tile: '7p' };
  state = run(state, { type: 'hu', seat: 1 });
  assert.equal(state.players[0].score, 100, '已退桌玩家不应被扣分');
  assert.ok(state.players[1].score > 0, '在场玩家应付分');
});

/* ------------------------------ 联机 ------------------------------ */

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
  return { id, host: host.data, guests, all: [host.data, ...guests] };
}

test('MJ02 联机开局忽略房主指定种子，客户端拿不到 rngState', async () => {
  const room = await openRoom();
  await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start', seed: 712839 });
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.guests[0])}`);
  assert.equal(st.status, 200);
  assert.equal(st.data.state.rngState, null);
  assert.equal(JSON.stringify(st.data).includes('712839'), false);
});

test('MJ06 对局中离席：席位标离线、凭证仍可读取并继续操作', async () => {
  const room = await openRoom();
  await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start' });
  const guest = room.guests[0];
  const left = await post(`${PREFIX}rooms/${room.id}/leave`, { ...guest });
  assert.equal(left.status, 200);
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(guest)}`);
  assert.equal(st.status, 200, '原凭证不应失效');
  assert.equal(st.data.seats[guest.seat].connected, false, '离席后应显示离线');
  assert.equal(st.data.state.players[guest.seat].id, `p${guest.seat}`, '席位与座位应保留');
});

test('MJ06 大厅中房主离席立即交接给在线玩家', async () => {
  const host = await post(`${PREFIX}rooms`, { name: '房主' });
  const id = host.data.roomId;
  const g1 = (await post(`${PREFIX}rooms/${id}/join`, { name: '甲' })).data;
  const left = await post(`${PREFIX}rooms/${id}/leave`, { ...host.data });
  assert.equal(left.status, 200);
  const st = await get(`${PREFIX}rooms/${id}/state?${creds(g1)}`);
  assert.equal(st.data.hostSeat, g1.seat, '房主应转交在线玩家');
  assert.equal(st.data.seats[host.data.seat].connected, false);
});

test('MJ06 大厅中离席的空位可由新玩家接管', async () => {
  const host = await post(`${PREFIX}rooms`, { name: '房主' });
  const id = host.data.roomId;
  const g1 = (await post(`${PREFIX}rooms/${id}/join`, { name: '甲' })).data;
  await post(`${PREFIX}rooms/${id}/leave`, { ...g1 });
  const g2 = await post(`${PREFIX}rooms/${id}/join`, { name: '乙' });
  assert.equal(g2.status, 200);
  assert.equal(g2.data.seat, g1.seat, '应接管离席者的席位');
  const st = await get(`${PREFIX}rooms/${id}/state?${creds(g2.data)}`);
  assert.equal(st.data.seats[g1.seat].name, '乙');
});

test('MJ06 复测：四席位在线时房主可开局', async () => {
  const room = await openRoom();
  const st = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  assert.equal(st.data.canStart, true, '四席位在线应可开局');
  const started = await post(`${PREFIX}rooms/${room.id}/action`, { ...room.host, type: 'start' });
  assert.equal(started.status, 200);
  const after = await get(`${PREFIX}rooms/${room.id}/state?${creds(room.host)}`);
  assert.equal(after.data.phase, 'playing');
});

test('MJ06 复测：大厅四人有一人离线时开局被拒', async () => {
  const host = await post(`${PREFIX}rooms`, { name: '房主' });
  const id = host.data.roomId;
  const g1 = (await post(`${PREFIX}rooms/${id}/join`, { name: '甲' })).data;
  const g2 = (await post(`${PREFIX}rooms/${id}/join`, { name: '乙' })).data;
  const g3 = (await post(`${PREFIX}rooms/${id}/join`, { name: '丙' })).data;
  assert.equal((await get(`${PREFIX}rooms/${id}/state?${creds(host.data)}`)).data.canStart, true);
  await post(`${PREFIX}rooms/${id}/leave`, { ...g3 });
  const st = await get(`${PREFIX}rooms/${id}/state?${creds(host.data)}`);
  assert.equal(st.data.seats.length, 4, '席位应保留供原玩家回桌');
  assert.equal(st.data.seats[g3.seat].connected, false);
  assert.equal(st.data.canStart, false, '有人离线时不应可开局');
  const started = await post(`${PREFIX}rooms/${id}/action`, { ...host.data, type: 'start' });
  assert.equal(started.status, 409, '服务端必须拒绝开局');
  assert.ok(started.data.message.includes('在线'), `错误信息应说明原因：${started.data.message}`);
});
