/* ==========================================================================
   麻将 · 双模式 联机房间（同源 SSE，服务端权威）
   - 复用 UNO / 博爱之城已验证的模式：EventSource 推状态 + 普通 POST 提交动作。
   - 不引入 WebSocket / socket.io / 第三方依赖；房间只在进程内存。
   - 模式（推倒胡 / 血战到底）在房间创建时锁定；手牌与牌墙留服务端，
     project() 只下发本座位可见手牌。
   ========================================================================== */
import { randomBytes } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { setInterval, clearInterval, setTimeout, clearTimeout } from 'node:timers';
import { json, securityHeaders } from '../http/response.js';
import { beginAdmission, readAdmission, beginMove } from './room-delivery.js';
import { createGame, applyAction, project, actorSeat, MODES } from '../../public/app/games/mahjong/engine.js';
import { createRiver, recordRiver } from '../../public/app/games/mahjong/river.js';

const PREFIX = '/api/games/mahjong/';
const ROOM_LIMIT = 48;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const SEAT_TTL_MS = 30 * 1000;
const HOST_GRACE_MS = 10000;
const BODY_LIMIT = 8192;
const MESSAGE_LIMIT = 30;
const BROADCAST_MS = 80;
const SWEEP_MS = 5 * 60 * 1000;
const PLAYER_COUNT = 4;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ACTION_BURST = 12;
const ACTION_INTERVAL_MS = 100;
const IP_WINDOW_MS = 10000;
const IP_MAX_REQUESTS = 120;

const rooms = new Map();
const newToken = () => randomBytes(12).toString('hex');
const MAX_BUFFERED_BYTES = 192 * 1024;

function cleanName(value) {
  return String(value || '').replace(/[\r\n<>]/g, '').trim().slice(0, 16) || '同学';
}

function newRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i += 1) code += CODE_ALPHABET[randomBytes(1)[0] % CODE_ALPHABET.length];
  return rooms.has(code) ? newRoomCode() : code;
}

function makeRoom(name, modeId, user = null) {
  const room = {
    id: newRoomCode(),
    createdAt: Date.now(),
    lastActivity: Date.now(),
    hostSeat: 0,
    phase: 'lobby',
    mode: typeof modeId === 'string' && Object.hasOwn(MODES, modeId) ? modeId : 'tuodao',
    seats: [{
      token: newToken(), name: user?.name || cleanName(name), userId: user?.username || null,
      connected: true, lastSeen: Date.now(), auto: false,
    }],
    state: null,
    version: 0,
    revision: 0, // 仅推进对局时递增，聊天和在线状态不使合法操作失效。
    listeners: new Map(),
    messages: [],
    rate: new Map(),
    hostTimer: null,
    broadcastTimer: null,
  };
  rooms.set(room.id, room);
  return room;
}

function touch(room) { room.lastActivity = Date.now(); }

function seatByToken(room, seat, token) {
  if (seat == null || typeof seat === 'boolean' || !/^[0-3]$/.test(String(seat))) return -1;
  const index = Number(seat);
  if (!Number.isInteger(index) || index < 0 || index >= room.seats.length) return -1;
  if (!token || room.seats[index].token !== token) return -1;
  return index;
}

function checkRate(room, seat) {
  let entry = room.rate.get(seat);
  const now = Date.now();
  if (!entry) { entry = { tokens: ACTION_BURST, last: now }; room.rate.set(seat, entry); }
  const refill = Math.floor((now - entry.last) / ACTION_INTERVAL_MS);
  if (refill > 0) { entry.tokens = Math.min(ACTION_BURST, entry.tokens + refill); entry.last = now; }
  if (entry.tokens <= 0) return false;
  entry.tokens -= 1;
  return true;
}

const ipHits = new Map();
function isLoopback(ip) { return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1'; }
function ipAllowed(ip) {
  if (isLoopback(ip)) return true;
  const now = Date.now();
  const list = (ipHits.get(ip) || []).filter((t) => now - t < IP_WINDOW_MS);
  if (list.length >= IP_MAX_REQUESTS) { ipHits.set(ip, list); return false; }
  list.push(now); ipHits.set(ip, list); return true;
}

function onlineSeats(room) {
  return room.seats.map((s, i) => ({ s, i })).filter(({ s }) => s.connected).map(({ i }) => i);
}

function reassignHost(room) {
  const host = room.seats[room.hostSeat];
  if (host?.connected) return;
  const candidates = onlineSeats(room);
  if (!candidates.length) return;
  room.hostSeat = candidates[0];
  return true;
}

function scheduleHostReassign(room) {
  if (room.hostTimer) return;
  room.hostTimer = setTimeout(() => { room.hostTimer = null; if (reassignHost(room)) broadcast(room); }, HOST_GRACE_MS);
  room.hostTimer.unref?.();
}

function cancelHostReassign(room) {
  if (room.hostTimer) { clearTimeout(room.hostTimer); room.hostTimer = null; }
}

// 只有凭证校验通过的前台同步、推送和操作会续期。广播及清理计时器不能续期。
function markOnline(room, seat) {
  touch(room);
  const entry = room.seats[seat];
  const returning = !entry.connected;
  entry.connected = true;
  entry.lastSeen = Date.now();
  if (seat === room.hostSeat) cancelHostReassign(room);
  // 宽限期内所有人都掉线时没有候选人，下一位回桌的人负责开局。
  const transferred = !room.hostTimer && reassignHost(room);
  if (returning || transferred) broadcast(room);
}

// SSE 活跃时由连接生命周期负责。只轮询的客户端用可见页心跳续期，
// 避免建房或入座后浏览器没有建立任何连接却仍占一席。
function refreshSeats(room) {
  const now = Date.now();
  let changed = false;
  room.seats.forEach((entry, seat) => {
    if (!entry.connected || room.listeners.get(seat)?.size || now - entry.lastSeen < SEAT_TTL_MS) return;
    entry.connected = false;
    if (seat === room.hostSeat) scheduleHostReassign(room);
    changed = true;
  });
  if (changed) scheduleBroadcast(room, BROADCAST_MS);
}
const presenceTimer = setInterval(() => { for (const room of rooms.values()) refreshSeats(room); }, 5000);
presenceTimer.unref?.();

function dropRoom(room) {
  cancelHostReassign(room);
  if (room.broadcastTimer) clearTimeout(room.broadcastTimer);
  room.state = null;
  room.messages.length = 0;
  rooms.delete(room.id);
}

function sweepRooms() {
  for (const [ip, hits] of ipHits) {
    if (!hits.length || hits[hits.length - 1] < Date.now() - IP_WINDOW_MS) ipHits.delete(ip);
  }
  for (const id of rooms.keys()) findRoom(id);
}
const sweepTimer = setInterval(sweepRooms, SWEEP_MS);
sweepTimer.unref?.();

function projectRoom(room, seat) {
  const state = room.state;
  const base = {
    roomId: room.id,
    seat,
    phase: room.phase,
    mode: room.mode,
    modeName: MODES[room.mode].name,
    playerCount: PLAYER_COUNT,
    hostSeat: room.hostSeat,
    version: room.version,
    revision: room.revision,
    seats: room.seats.map((s, i) => ({
      name: s.name, connected: s.connected, isHost: i === room.hostSeat, isAccount: Boolean(s.userId),
      score: state?.players[i]?.score ?? 0,
      won: Boolean(state?.players[i]?.won),
    })),
    // MJ06 复测：四人席位必须都在线，避免开局后卡在离线席位。
    canStart: room.phase === 'lobby' && seat === room.hostSeat
      && room.seats.length >= PLAYER_COUNT && room.seats.every((s) => s.connected),
    messages: room.messages.slice(-MESSAGE_LIMIT),
  };
  if (!state) return base;
  // 常规推送只附最近四行。查阅牌谱时按需读取公开记录。
  const view = project({ ...state, log: state.log.slice(-4) }, seat);
  return {
    ...base,
    state: view,
    river: room.river.rows.map(row => row.slice()),
    myTurn: room.phase === 'playing' && actorSeat(state) === seat,
    canRematch: room.phase === 'over' && seat === room.hostSeat
      && room.seats.length >= PLAYER_COUNT && room.seats.every((s) => s.connected),
  };
}

function broadcast(room) {
  if (room.broadcastTimer) { clearTimeout(room.broadcastTimer); room.broadcastTimer = null; }
  room.version += 1;
  for (const [seat, set] of room.listeners) {
    if (!set.size) { room.listeners.delete(seat); continue; }
    let payload;
    try { payload = JSON.stringify(projectRoom(room, seat)); } catch { continue; }
    const frame = 'event: state\ndata: ' + payload + '\n\n';
    for (const res of set) {
      if (res.writableEnded || res.destroyed || res.writableLength > MAX_BUFFERED_BYTES) {
        res.destroy();
        continue;
      }
      try { res.write(frame); } catch { res.destroy(); }
    }
  }
}

function scheduleBroadcast(room, delay = 0) {
  if (delay <= 0) { broadcast(room); return; }
  if (room.broadcastTimer) return;
  room.broadcastTimer = setTimeout(() => { room.broadcastTimer = null; broadcast(room); }, delay);
  room.broadcastTimer.unref?.();
}

function writeStream(room, seat, req, res) {
  markOnline(room, seat);
  res.writeHead(200, {
    ...securityHeaders(),
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'Content-Encoding': 'identity',
  });
  res.write('retry: 2000\n\n');
  if (!room.listeners.has(seat)) room.listeners.set(seat, new Set());
  room.listeners.get(seat).add(res);
  const entry = room.seats[seat];
  // EventSource 无法读取响应头。首帧带本次请求编号，自动重连会拿到新编号。
  const requestId = res.getHeader('X-Request-ID');
  const id = requestId ? `id: ${requestId}\n` : '';
  res.write(`${id}event: state\ndata: ${JSON.stringify(projectRoom(room, seat))}\n\n`);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) { try { res.write(': ping\n\n'); } catch { /* closed */ } }
  }, 30000);
  heartbeat.unref?.();

  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    clearInterval(heartbeat);
    const set = room.listeners.get(seat);
    set?.delete(res);
    if (set && !set.size) room.listeners.delete(seat);
    // MJ06：原判断用连接建立时的 wasConnected 快照（恒真），离线与房主交接分支永不触发。
    // 改为按「该席位是否还有 SSE 监听」判断，刷新瞬间不会误判离线。
    if (!room.listeners.has(seat) && entry === room.seats[seat] && entry.connected) {
      touch(room);
      entry.connected = false;
      entry.lastSeen = Date.now();
      if (seat === room.hostSeat) scheduleHostReassign(room);
      scheduleBroadcast(room, BROADCAST_MS);
    }
  };
  res.once('close', close);
  res.once('error', close);
  req.once('error', close);
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.length;
    if (size > BODY_LIMIT) throw new Error('请求内容过长');
    chunks.push(data);
  }
  try {
    // 先合并字节再解码，避免中文姓名跨网络分片时变为替换字符。
    const data = JSON.parse(Buffer.concat(chunks, size).toString('utf8') || '{}');
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error();
    return data;
  } catch { throw new Error('请求格式无效'); }
}

function fail(res, status, message) {
  json(res, status, { ok: false, message });
}

function findRoom(id) {
  const room = rooms.get(String(id || '').toUpperCase());
  if (!room) return null;
  if (room.listeners.size || Date.now() - room.lastActivity < ROOM_TTL_MS) return room;
  dropRoom(room);
  return null;
}

/* ------------------------------ 路由 ------------------------------ */
export async function handleMahjongRequest(req, res, url, user = null) {
  const path = url.pathname;
  if (!path.startsWith(PREFIX)) return false;
  if (!ipAllowed(req.socket?.remoteAddress || '')) { fail(res, 429, '请求过于频繁，请稍后重试。'); return true; }
  const rest = path.slice(PREFIX.length);
  const method = req.method || 'GET';

  try {
    if (rest === 'rooms' && method === 'GET' && req.headers['x-room-admission']) {
      readAdmission(req, res, rooms, user);
      return true;
    }
    if (rest === 'rooms' && method === 'POST') {
      const body = await readBody(req);
      const admit = beginAdmission(res, rooms, user, '', body);
      if (!admit) return true;
      if (rooms.size >= ROOM_LIMIT) sweepRooms();
      if (rooms.size >= ROOM_LIMIT) { fail(res, 429, '房间已满，请稍后再试。'); return true; }
      const room = makeRoom(body.name, body.mode, user);
      admit(room, 0, { mode: room.mode });
      broadcast(room);
      return true;
    }

    const joinMatch = /^rooms\/([^/]+)\/join$/.exec(rest);
    if (joinMatch && method === 'POST') {
      const room = findRoom(joinMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      const body = await readBody(req);
      const admit = beginAdmission(res, rooms, user, joinMatch[1].toUpperCase(), body);
      if (!admit) return true;
      // 读取请求期间另一名玩家可能已开始对局。
      if (findRoom(room.id) !== room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      if (room.phase !== 'lobby') { fail(res, 409, '牌局已经开始。'); return true; }
      refreshSeats(room);
      // 主动离席已撤销凭证，可立即补位。断流从最后一条连接关闭时起保留
      // 30 秒；仅轮询的玩家从上次心跳起算，不再额外延长一个保留期。
      const now = Date.now();
      let seat = room.seats.findIndex(s => !s.connected && (!s.token || now - s.lastSeen >= SEAT_TTL_MS));
      if (seat < 0) {
        if (room.seats.length >= PLAYER_COUNT) { fail(res, 409, '房间人数已满。'); return true; }
        seat = room.seats.length;
        room.seats.push({ token: '', name: '', userId: null, connected: false, lastSeen: 0, auto: false });
      }
      room.seats[seat] = {
        token: newToken(), name: user?.name || cleanName(body.name), userId: user?.username || null,
        connected: true, lastSeen: Date.now(), auto: false,
      };
      touch(room);
      room.rate.delete(seat);
      if (seat === room.hostSeat) cancelHostReassign(room);
      // 原房主离开或宽限期结束时可能无人接手。
      else if (!room.hostTimer && !room.seats[room.hostSeat].connected) room.hostSeat = seat;
      admit(room, seat, { mode: room.mode });
      broadcast(room);
      return true;
    }

    const eventMatch = /^rooms\/([^/]+)\/events$/.exec(rest);
    if (eventMatch && method === 'GET') {
      const room = findRoom(eventMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      const seat = seatByToken(room, url.searchParams.get('seat'), url.searchParams.get('token'));
      if (seat < 0) { fail(res, 403, '房间凭证无效。'); return true; }
      writeStream(room, seat, req, res);
      return true;
    }

    const stateMatch = /^rooms\/([^/]+)\/state$/.exec(rest);
    if (stateMatch && method === 'GET') {
      const room = findRoom(stateMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      const seat = seatByToken(room, url.searchParams.get('seat'), url.searchParams.get('token'));
      if (seat < 0) { fail(res, 403, '房间凭证无效。'); return true; }
      if (url.searchParams.get('live') === '1') markOnline(room, seat);
      if (url.searchParams.get('history') === '1') {
        json(res, 200, { ok:true, revision:room.revision, log:(room.state?.log || []).map(({text})=>({text})) });
        return true;
      }
      const version = Number(url.searchParams.get('version') || 0);
      if (version && version === room.version) { json(res, 200, { ok: true, unchanged: true, version }); return true; }
      json(res, 200, { ok: true, ...projectRoom(room, seat) });
      return true;
    }

    // MJ06：主动离席。对局中不删除席位与凭证，原玩家可凭原凭证回桌；
    // 大厅主动离席立即腾空，避免旧标签页的滞后心跳抢回座位。
    const leaveMatch = /^rooms\/([^/]+)\/leave$/.exec(rest);
    if (leaveMatch && method === 'POST') {
      const body = await readBody(req);
      const room = findRoom(leaveMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      const seat = seatByToken(room, body.seat, body.token);
      if (seat < 0) { fail(res, 403, '房间凭证无效。'); return true; }
      touch(room);
      const entry = room.seats[seat];
      entry.connected = false;
      entry.lastSeen = Date.now();
      if (room.phase === 'lobby') {
        entry.token = null;
        entry.userId = null;
        entry.name = '空位';
      }
      for (const stream of room.listeners.get(seat) || []) {
        try { stream.end(); } catch { /* 已断开 */ }
      }
      room.listeners.delete(seat);
      // 大厅中主动离席立即交接；对局中保留宽限，避免刷新瞬间误交接。
      if (seat === room.hostSeat) {
        if (room.phase === 'lobby') {
          cancelHostReassign(room);
          reassignHost(room);
        } else scheduleHostReassign(room);
      }
      if (room.phase === 'lobby' && room.seats.every(s => !s.token)) dropRoom(room);
      else broadcast(room);
      json(res, 200, { ok: true, keepSeat: room.phase !== 'lobby' });
      return true;
    }

    const actionMatch = /^rooms\/([^/]+)\/action$/.exec(rest);
    if (actionMatch && method === 'POST') {
      const body = await readBody(req);
      const room = findRoom(actionMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      const seat = seatByToken(room, body.seat, body.token);
      if (seat < 0) { fail(res, 403, '房间凭证无效。'); return true; }
      if (!checkRate(room, seat)) { fail(res, 429, '操作太快了，请稍后再试。'); return true; }
      markOnline(room, seat);
      if (body.type === 'ping') { json(res, 200, { ok: true }); return true; }
      const confirm = beginMove(res, room.seats[seat], body, () =>
        json(res, 200, body.type === 'chat' ? { ok: true } : { ok: true, revision: room.revision }));
      if (!confirm) return true;
      if (body.type === 'chat') {
        const text = String(body.text || '').replace(/[\r\n<>]/g, '').trim().slice(0, 120);
        if (!text) { fail(res, 400, '消息不能为空。'); return true; }
        room.messages.push({ seat, name: room.seats[seat].name, text, at: Date.now() });
        if (room.messages.length > MESSAGE_LIMIT) room.messages.shift();
        scheduleBroadcast(room, BROADCAST_MS);
        confirm();
        return true;
      }
      if (body.expectedRevision != null && body.expectedRevision !== room.revision) {
        fail(res, 409, '牌局已更新，请按当前牌面操作。'); return true;
      }
      if (body.type === 'start' || body.type === 'rematch') {
        const rematch = body.type === 'rematch';
        if (room.phase !== (rematch ? 'over' : 'lobby') || seat !== room.hostSeat) {
          fail(res, 403, rematch ? '仅房主可再来一局。' : '仅房主可开始牌局。'); return true;
        }
        refreshSeats(room);
        if (room.seats.length < PLAYER_COUNT || onlineSeats(room).length < PLAYER_COUNT) {
          fail(res, 409, rematch ? '需要 4 名玩家在线才能再来一局。' : '需要 4 名玩家在线才能开局。'); return true;
        }
        room.river = createRiver();
        room.state = createGame({
          playerCount: PLAYER_COUNT,
          names: room.seats.map((s) => s.name),
          seed: randomBytes(4).readUInt32BE(0),
          mode: room.mode,
        });
        room.phase = 'playing';
        if (rematch) room.messages.length = 0;
        room.revision += 1;
        broadcast(room);
        confirm();
        return true;
      }
      if (!room.state || room.phase !== 'playing') { fail(res, 409, '牌局尚未开始。'); return true; }
      const expected = actorSeat(room.state);
      if (expected !== seat) { fail(res, 403, '现在不是你的回合。'); return true; }
      const { type, suit, tile, choice, combo } = body;
      const result = applyAction(room.state, { type, suit, tile, choice, combo, seat });
      if (result.error) { fail(res, 400, result.error); return true; }
      room.state = result.state;
      recordRiver(room.river, { type, choice }, room.state);
      if (room.state.phase === 'over') room.phase = 'over';
      room.revision += 1;
      // 打牌即时送达，不与聊天、入离席共用延迟合并窗口。
      broadcast(room);
      confirm();
      return true;
    }

    fail(res, 404, '接口不存在或请求方法不受支持。');
    return true;
  } catch (error) {
    fail(res, 400, error?.message || '请求处理失败。');
    return true;
  }
}
