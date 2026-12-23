/* ==========================================================================
   博爱之城 · 三献行动 联机房间（同源 SSE，服务端权威）
   - 复用 UNO / 平谷卫道已验证的模式：EventSource 推状态 + 普通 POST 提交动作。
   - 不引入 WebSocket / socket.io / 第三方依赖；房间只在进程内存。
   - 题库答案、事件牌堆与 RNG 均留在服务端；project() 不下发答案。
   ========================================================================== */
import { randomBytes } from 'node:crypto';
import { setInterval, clearInterval, setTimeout, clearTimeout } from 'node:timers';
import { json, securityHeaders } from '../http/response.js';
import { createGame, applyAction, project, actorSeat, RULES } from '../../public/app/games/boai/engine.js';

const PREFIX = '/api/games/boai/';
const ROOM_LIMIT = 48;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const SEAT_TTL_MS = 30 * 1000;
const HOST_GRACE_MS = 10000;
const BODY_LIMIT = 8192;
const MESSAGE_LIMIT = 30;
const BROADCAST_MS = 80;
const SWEEP_MS = 5 * 60 * 1000;
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 7;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ACTION_BURST = 12;
const ACTION_INTERVAL_MS = 100;
const IP_WINDOW_MS = 10000;
const IP_MAX_REQUESTS = 120;

const rooms = new Map();
const newToken = () => randomBytes(12).toString('hex');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function cleanName(value) {
  return String(value || '').replace(/[\r\n<>]/g, '').trim().slice(0, 16) || '同学';
}

function newRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i += 1) code += CODE_ALPHABET[randomBytes(1)[0] % CODE_ALPHABET.length];
  return rooms.has(code) ? newRoomCode() : code;
}

function makeRoom(name, playerCount, user = null) {
  const room = {
    id: newRoomCode(),
    createdAt: Date.now(),
    lastActivity: Date.now(),
    hostSeat: 0,
    phase: 'lobby',
    playerCount: clamp(Number(playerCount) || 4, MIN_PLAYERS, MAX_PLAYERS),
    seats: [{
      token: newToken(), name: user?.name || cleanName(name), userId: user?.username || null,
      connected: true, lastSeen: Date.now(), auto: false,
    }],
    state: null,
    version: 0,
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
  broadcast(room);
}

function scheduleHostReassign(room) {
  if (room.hostTimer) return;
  room.hostTimer = setTimeout(() => { room.hostTimer = null; reassignHost(room); }, HOST_GRACE_MS);
  room.hostTimer.unref?.();
}

function cancelHostReassign(room) {
  if (room.hostTimer) { clearTimeout(room.hostTimer); room.hostTimer = null; }
}

function sweepRooms() {
  const cutoff = Date.now() - ROOM_TTL_MS;
  for (const [id, room] of rooms) {
    if (room.lastActivity >= cutoff || room.listeners.size) continue;
    room.state = null; room.messages.length = 0; rooms.delete(id);
  }
}
const sweepTimer = setInterval(sweepRooms, SWEEP_MS);
sweepTimer.unref?.();

function projectRoom(room, seat) {
  const state = room.state;
  const base = {
    roomId: room.id,
    seat,
    phase: room.phase,
    playerCount: room.playerCount,
    hostSeat: room.hostSeat,
    version: room.version,
    seats: room.seats.map((s, i) => ({
      name: s.name, connected: s.connected, isHost: i === room.hostSeat, isAccount: Boolean(s.userId),
      love: state?.players[i]?.love ?? RULES.initialLove,
      position: state?.players[i]?.position ?? 0,
      title: state?.players[i]?.title || '',
      retired: Boolean(state?.players[i]?.retired),
    })),
    canStart: room.phase === 'lobby' && seat === room.hostSeat && room.seats.length >= MIN_PLAYERS,
    canSetPlayerCount: room.phase === 'lobby' && seat === room.hostSeat,
    messages: room.messages.slice(-MESSAGE_LIMIT),
  };
  if (!state) return base;
  const view = project(state, seat);
  return {
    ...base,
    state: view,
    myTurn: (state.pending ? actorSeat(state) : state.turn) === seat,
    canRematch: room.phase === 'over' && seat === room.hostSeat,
  };
}

function broadcast(room) {
  room.version += 1;
  for (const [seat, set] of room.listeners) {
    if (!set.size) { room.listeners.delete(seat); continue; }
    let payload;
    try { payload = JSON.stringify(projectRoom(room, seat)); } catch { continue; }
    for (const res of set) {
      if (res.writableEnded || res.destroyed) { set.delete(res); continue; }
      try { res.write(`event: state\ndata: ${payload}\n\n`); } catch { set.delete(res); }
    }
    if (!set.size) room.listeners.delete(seat);
  }
  touch(room);
}

function scheduleBroadcast(room, delay = 0) {
  if (delay <= 0) { broadcast(room); return; }
  if (room.broadcastTimer) return;
  room.broadcastTimer = setTimeout(() => { room.broadcastTimer = null; broadcast(room); }, delay);
  room.broadcastTimer.unref?.();
}

function writeStream(room, seat, req, res) {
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
  const wasConnected = entry?.connected;
  if (entry) { entry.connected = true; entry.lastSeen = Date.now(); }
  if (entry && seat === room.hostSeat) cancelHostReassign(room);
  res.write(`event: state\ndata: ${JSON.stringify(projectRoom(room, seat))}\n\n`);
  if (!wasConnected) scheduleBroadcast(room, BROADCAST_MS);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) { try { res.write(': ping\n\n'); } catch { /* closed */ } }
  }, 30000);
  heartbeat.unref?.();

  const close = () => {
    clearInterval(heartbeat);
    room.listeners.get(seat)?.delete(res);
    if (!room.listeners.get(seat)?.size) room.listeners.delete(seat);
    // BOAI-06：不能再以建连时的 wasConnected 快照判断；该值几乎恒为 true。
    // 只要该席位已无任何 SSE 连接，就视为离线并触发房主交接。
    if (entry && !room.listeners.has(seat)) {
      entry.connected = false;
      entry.lastSeen = Date.now();
      if (seat === room.hostSeat) scheduleHostReassign(room);
      scheduleBroadcast(room, BROADCAST_MS);
    }
  };
  req.on('close', close);
  req.on('error', close);
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > BODY_LIMIT) throw new Error('请求内容过长');
  }
  try { return JSON.parse(raw || '{}'); } catch { throw new Error('请求格式无效'); }
}

function fail(res, status, message) {
  json(res, status, { ok: false, message });
}

function findRoom(id) {
  const room = rooms.get(String(id || '').toUpperCase());
  if (!room) return null;
  room.lastActivity = Date.now();
  return room;
}

/* ------------------------------ 路由 ------------------------------ */
export async function handleBoaiRequest(req, res, url, user = null) {
  const path = url.pathname;
  if (!path.startsWith(PREFIX)) return false;
  if (!ipAllowed(req.socket?.remoteAddress || '')) { fail(res, 429, '请求过于频繁，请稍后重试。'); return true; }
  const rest = path.slice(PREFIX.length);
  const method = req.method || 'GET';

  try {
    if (rest === 'rooms' && method === 'POST') {
      const body = await readBody(req);
      if (rooms.size >= ROOM_LIMIT) { fail(res, 429, '房间已满，请稍后再试。'); return true; }
      const room = makeRoom(body.name, body.playerCount, user);
      const session = { roomId: room.id, seat: 0, token: room.seats[0].token, playerCount: room.playerCount };
      json(res, 200, { ok: true, ...session });
      broadcast(room);
      return true;
    }

    const joinMatch = /^rooms\/([^/]+)\/join$/.exec(rest);
    if (joinMatch && method === 'POST') {
      const room = findRoom(joinMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      if (room.phase !== 'lobby') { fail(res, 409, '牌局已经开始。'); return true; }
      if (room.seats.length >= room.playerCount) { fail(res, 409, '房间人数已满。'); return true; }
      const body = await readBody(req);
      const seat = room.seats.length;
      room.seats.push({
        token: newToken(), name: user?.name || cleanName(body.name), userId: user?.username || null,
        connected: true, lastSeen: Date.now(), auto: false,
      });
      json(res, 200, { ok: true, roomId: room.id, seat, token: room.seats[seat].token });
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
      const version = Number(url.searchParams.get('version') || 0);
      if (version && version === room.version) { json(res, 200, { ok: true, unchanged: true, version }); return true; }
      json(res, 200, { ok: true, ...projectRoom(room, seat) });
      return true;
    }

    // BOAI-06：玩家主动离开，立即释放席位并把房主交给在线玩家。
    const leaveMatch = /^rooms\/([^/]+)\/leave$/.exec(rest);
    if (leaveMatch && method === 'POST') {
      const room = findRoom(leaveMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      const body = await readBody(req);
      const seat = seatByToken(room, body.seat, body.token);
      if (seat < 0) { fail(res, 403, '房间凭证无效。'); return true; }
      const entry = room.seats[seat];
      if (entry) {
        entry.connected = false;
        entry.lastSeen = Date.now();
        for (const s of room.listeners.get(seat) || []) { try { s.end(); } catch { /* ignore */ } }
        room.listeners.delete(seat);
      }
      if (seat === room.hostSeat) {
        cancelHostReassign(room);
        reassignHost(room);
      }
      broadcast(room);
      json(res, 200, { ok: true });
      return true;
    }

    const actionMatch = /^rooms\/([^/]+)\/action$/.exec(rest);
    if (actionMatch && method === 'POST') {
      const room = findRoom(actionMatch[1]);
      if (!room) { fail(res, 404, '房间不存在或已过期。'); return true; }
      const body = await readBody(req);
      const seat = seatByToken(room, body.seat, body.token);
      if (seat < 0) { fail(res, 403, '房间凭证无效。'); return true; }
      if (!checkRate(room, seat)) { fail(res, 429, '操作太快了，请稍后再试。'); return true; }
      touch(room);

      if (body.type === 'ping') { json(res, 200, { ok: true }); return true; }
      if (body.type === 'chat') {
        const text = String(body.text || '').replace(/[\r\n<>]/g, '').trim().slice(0, 120);
        if (!text) { fail(res, 400, '消息不能为空。'); return true; }
        room.messages.push({ seat, name: room.seats[seat].name, text, at: Date.now() });
        if (room.messages.length > MESSAGE_LIMIT) room.messages.shift();
        scheduleBroadcast(room, BROADCAST_MS);
        json(res, 200, { ok: true });
        return true;
      }
      if (body.type === 'setPlayerCount') {
        if (room.phase !== 'lobby' || seat !== room.hostSeat) { fail(res, 403, '仅房主可在开局前调整人数。'); return true; }
        const count = clamp(Number(body.playerCount) || 4, MIN_PLAYERS, MAX_PLAYERS);
        if (count < room.seats.length) { fail(res, 409, '当前人数已超过新上限。'); return true; }
        room.playerCount = count;
        broadcast(room);
        json(res, 200, { ok: true });
        return true;
      }
      if (body.type === 'start') {
        if (room.phase !== 'lobby' || seat !== room.hostSeat) { fail(res, 403, '仅房主可开始牌局。'); return true; }
        if (room.seats.length < MIN_PLAYERS) { fail(res, 409, `至少需要 ${MIN_PLAYERS} 名玩家。`); return true; }
        room.state = createGame({
          playerCount: room.seats.length,
          names: room.seats.map((s) => s.name),
          seed: Number(body.seed) || Date.now() % 2147483647,
          orderRoll: true,
        });
        room.phase = 'playing';
        broadcast(room);
        json(res, 200, { ok: true });
        return true;
      }
      if (body.type === 'rematch') {
        if (room.phase !== 'over' || seat !== room.hostSeat) { fail(res, 403, '仅房主可再来一局。'); return true; }
        room.state = createGame({
          playerCount: room.seats.length,
          names: room.seats.map((s) => s.name),
          seed: Number(body.seed) || Date.now() % 2147483647,
          orderRoll: true,
        });
        room.phase = 'playing';
        room.messages.length = 0;
        broadcast(room);
        json(res, 200, { ok: true });
        return true;
      }
      if (!room.state || room.phase !== 'playing') { fail(res, 409, '牌局尚未开始。'); return true; }
      const expected = room.state.pending ? actorSeat(room.state) : room.state.turn;
      if (expected !== seat) { fail(res, 403, '现在不是你的回合。'); return true; }
      const result = applyAction(room.state, { ...body, seat });
      if (result.error) { fail(res, 400, result.error); return true; }
      room.state = result.state;
      if (room.state.phase === 'over') room.phase = 'over';
      scheduleBroadcast(room, BROADCAST_MS);
      json(res, 200, { ok: true });
      return true;
    }

    fail(res, 404, '接口不存在或请求方法不受支持。');
    return true;
  } catch (error) {
    fail(res, 400, error?.message || '请求处理失败。');
    return true;
  }
}
