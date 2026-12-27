// Ephemeral, seat-authenticated tables. The rules adapter alone can construct
// a player's view. Never serialize a table, game state or seat credential list.
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { setTimeout, clearTimeout } from 'node:timers';
import { json } from '../http/response.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BODY = 16384;
const IDLE = 2 * 60 * 60 * 1000;
const OFFLINE = 27000;
const RESERVE = 45000;
const validKey = /^[\da-f]{40}$/;

class TableError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
export function check(condition, message, status = 409) {
  if (!condition) throw new TableError(message, status);
}

function clean(value, limit) {
  return typeof value === 'string' ? Array.from(value.replace(/[\u0000-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/gu, '').trim()).slice(0, limit).join('') : '';
}
async function readBody(req) {
  const parts = [];
  let bytes = 0;
  for await (const part of req) {
    bytes += part.length;
    check(bytes <= MAX_BODY, '请求内容过长。', 413);
    parts.push(part);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { /* checked below */ }
  check(body && typeof body === 'object' && !Array.isArray(body), '请求格式有误。', 400);
  return body;
}

export function createRemoteTable(rules, { now = Date.now, limit = 48, waitMs = 6500 } = {}) {
  const rooms = new Map();
  // Clear abandoned rooms even if the last browser never reconnects and no
  // one else visits the service. A single idle timer serves the entire game.
  let cleanup = null;
  function scheduleCleanup() {
    if (cleanup || !rooms.size) return;
    cleanup = setTimeout(() => {
      cleanup = null;
      const time = now();
      for (const room of rooms.values()) refresh(room, time);
      scheduleCleanup();
    }, 15000);
    cleanup.unref();
  }
  const offset = rules.coordinator ? 1 : 0;
  const reply = (res, status, data) => {
    if (!res.destroyed && !res.writableEnded) json(res, status, data, { 'Cache-Control': 'no-store, private' });
  };
  const fail = (res, status, message) => reply(res, status, { ok: false, message });

  function snapshot(room, who) {
    return {
      code: room.code, seat: who.seat, host: room.host, phase: room.phase, round: room.round,
      settings: room.settings, version: room.version, revision: room.revision, receipt: who.applied[0]?.id,
      seats: room.seats.map(s => s && ({ name: s.name, seat: s.seat, online: s.online })),
      messages: room.messages,
      state: room.game ? rules.view(room, who.seat) : null,
    };
  }
  function send(room, who, res, issue = false) {
    const payload = { ok: true, table: snapshot(room, who) };
    if (issue) payload.token = who.token;
    reply(res, 200, payload);
  }
  function wake(room) {
    room.version++;
    for (const entry of room.seats) entry?.pending?.('changed');
  }
  function close(room) {
    rooms.delete(room.code);
    if (!rooms.size && cleanup) { clearTimeout(cleanup); cleanup = null; }
    for (const entry of room.seats) entry?.pending?.('closed');
  }
  function refresh(room, time) {
    if (time - room.last >= IDLE) { close(room); return false; }
    let changed = false;
    for (const member of room.seats) {
      if (!member) continue;
      const age = time - member.seen;
      if (member.online && age >= OFFLINE) {
        member.online = false;
        changed = true;
      }
      if (age >= RESERVE && room.phase === 'lobby' && !(offset && member.seat === room.host)) {
        member.pending?.('invalid');
        room.seats[member.seat] = null;
        changed = true;
      }
    }
    if (!room.seats.some(Boolean) || (offset && room.phase === 'lobby' &&
        !room.seats.slice(1).some(Boolean) && time - room.seats[room.host].seen >= RESERVE)) {
      close(room);
      return false;
    }
    const host = room.seats[room.host];
    if (!offset && (!host || time - host.seen >= RESERVE)) {
      const next = room.seats.find(s => s?.online);
      if (next && room.host !== next.seat) {
        room.host = next.seat;
        changed = true;
      }
    }
    if (changed) wake(room);
    return true;
  }
  function find(code, time) {
    const room = rooms.get(code);
    check(room && refresh(room, time), '房间已结束、已过期或房间码有误。', 410);
    return room;
  }
  function authenticate(room, token, time) {
    const member = typeof token === 'string' && validKey.test(token) && room.seats.find(s => s?.token === token);
    check(member, '座位凭证已失效，请重新加入。', 403);
    if (time - member.window >= 1000) { member.window = time; member.requests = 0; }
    check(++member.requests <= 22, '操作过快，请稍后再试。', 429);
    member.seen = room.last = time;
    if (!member.online) {
      member.online = true;
      if (!offset && !room.seats[room.host]) room.host = member.seat;
      wake(room);
    }
    return member;
  }
  function enter(body, res, time) {
    const creating = body.op === 'create';
    const code = clean(body.code, 8).toUpperCase();
    const nonce = body.nonce;
    check(typeof nonce === 'string' && /^[\da-f]{32}$/.test(nonce), '请刷新后重试。', 400);
    // A response lost just after admission may be retried with the same random request ID.
    for (const existing of rooms.values()) {
      if (!refresh(existing, time)) continue;
      const known = existing.seats.find(s => s && s.nonce === nonce && time - s.admitted < 30000);
      if (known) {
        check(known.creating === creating && (creating || existing.code === code), '加入请求已更改，请重试。');
        return send(existing, known, res, true);
      }
    }
    const name = clean(body.name, 14);
    let room;
    if (creating) {
      const settings = rules.configure(body.settings || {});
      check(rooms.size < limit, '房间已满，请稍后再开。', 503);
      let next;
      do { next = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); }
      while (rooms.has(next));
      room = {
        code: next, settings, seats: Array(settings.count + offset).fill(null),
        host: 0, game: null, messages: [], msg: 0, phase: 'lobby', round: 0,
        version: 0, revision: 0, last: time,
      };
      rooms.set(next, room);
      scheduleCleanup();
    } else {
      room = find(code, time);
      check(room.phase === 'lobby', '对局已经开始。请从原标签页恢复自己的座位。');
    }
    const seat = room.seats.findIndex(s => !s);
    check(seat >= 0, '房间已满。离线座位会在大厅保留 45 秒。');
    const who = {
      seat, name: offset && creating ? '协调员' : name || '玩家 ' + (seat + 1 - offset),
      token: randomBytes(20).toString('hex'), admitted: time, nonce, creating,
      online: true, seen: time, pending: null, window: time, requests: 0, applied: [],
    };
    room.last = time;
    room.seats[seat] = who;
    if (!offset && !room.seats[room.host]) room.host = seat;
    wake(room);
    send(room, who, res, true);
  }

  // One bounded waiter per seat. A stalled proxy cannot retain an unbounded
  // stream, and credentials never go into URLs, invitation links or telemetry.
  function watch(room, who, res, since) {
    who.pending?.('unchanged');
    if (String(room.version) !== since) return send(room, who, res);
    const done = kind => {
      if (who.pending !== done) return;
      who.pending = null;
      clearTimeout(timer);
      res.off('close', cancel);
      if (kind === 'closed') fail(res, 410, '房间已结束。');
      else if (kind === 'invalid') fail(res, 403, '座位已释放。');
      else if (kind === 'changed') send(room, who, res);
      else if (kind === 'unchanged') reply(res, 200, { ok: true, unchanged: true });
    };
    const cancel = () => done('cancel');
    const timer = setTimeout(() => done('unchanged'), waitMs);
    timer.unref();
    who.pending = done;
    res.once('close', cancel);
  }

  return async function handle(req, res) {
    try {
      if (req.method === 'GET') {
        const time = now();
        const room = find(req.headers['x-table-code'], time);
        const who = authenticate(room, req.headers['x-table-seat'], time);
        return watch(room, who, res, req.headers['x-table-version']);
      }
      check(req.method === 'POST', '请求方式不支持。', 405);
      const body = await readBody(req);
      const time = now();
      if (body.op === 'create' || body.op === 'join') return enter(body, res, time);
      const room = find(body.code, time);
      const who = authenticate(room, body.token, time);
      const host = who.seat === room.host;
      // A reused connection can close after an action succeeds. A transport
      // replay must return this seat's current view without applying it again.
      let receipt;
      if (body.moveId !== undefined) {
        const id = body.moveId;
        check(typeof id === 'string' && /^[a-f0-9]{32}$/.test(id), '操作编号无效。', 400);
        const digest = createHash('sha256').update(JSON.stringify(body)).digest('hex');
        const old = who.applied.find(r => r.id === id);
        if (old) {
          check(old.digest === digest, '操作内容已改变，请核对牌桌。');
          return send(room, who, res);
        }
        receipt = { id, digest };
      }
      switch (body.op) {
        case 'close':
          check(host, '仅房主可以结束房间。', 403);
          check(body.round === room.round, '房间已重新开局。');
          close(room);
          return reply(res, 200, { ok: true, closed: true });
        case 'leave':
          check(room.phase === 'lobby' && body.round === room.round, '已发牌，座位会保留供本人重连。');
          if (offset && host) close(room);
          else {
            who.pending?.('invalid');
            room.seats[who.seat] = null;
            if (host) room.host = (room.seats.find(s => s?.online) || room.seats.find(Boolean))?.seat ?? 0;
            if (room.seats.some(Boolean)) wake(room);
            else close(room);
          }
          return reply(res, 200, { ok: true, closed: true });
        case 'chat': {
          const text = clean(body.text, 120);
          check(text, '请输入发言。', 400);
          check(!who.spoke || time - who.spoke >= 650, '发言过快，请稍后再试。', 429);
          who.spoke = time;
          room.messages.push({ id: ++room.msg, seat: who.seat, name: who.name, text });
          if (room.messages.length > 30) room.messages.shift();
          break;
        }
        case 'start':
        case 'rematch':
          check(host, '只有房主可以发牌。', 403);
          check(room.phase === (body.op === 'start' ? 'lobby' : 'over') && body.revision === room.revision, '当前无法发牌。');
          check(room.seats.every(s => s?.online), '请等所有座位到齐并在线。');
          rules.start(room);
          room.phase = 'playing';
          room.messages = [];
          room.round++;
          room.revision++;
          break;
        case 'act':
          check(body.action && typeof body.action === 'object' && !Array.isArray(body.action), '缺少操作。', 400);
          check(room.phase === 'playing' && (body.revision === room.revision ||
            rules.concurrent?.(room, who.seat, body.action, body.revision)), '对局已更新，请核对当前步骤。');
          // Different players may cast once on the same ballot generation.
          if (rules.act(room, who.seat, body.action) !== false) room.revision++;
          if (room.game.winner) room.phase = 'over';
          break;
        default:
          check(false, '未知房间操作。', 400);
      }
      if (receipt) {
        who.applied.unshift(receipt);
        if (who.applied.length > 16) who.applied.pop();
      }
      wake(room);
      send(room, who, res);
    } catch (error) {
      if (error instanceof TableError) return fail(res, error.status, error.message);
      fail(res, 500, '房间暂时不可用，请重试。');
    }
  };
}
