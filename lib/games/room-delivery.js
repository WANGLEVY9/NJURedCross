// A reused HTTP connection can disappear after the server has already committed.
// Receipts belong to the live seat object. A replacement never inherits them.
import { createHash } from 'node:crypto';
import { json } from '../http/response.js';

const admissions = new WeakMap();
const moves = new WeakMap();
const valid = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
const digest = body => createHash('sha256').update(JSON.stringify(body)).digest('hex');
const deny = (res, status, message) => { json(res, status, { ok: false, message }); return null; };

function find(rooms, id, user) {
  if (!valid(id)) return null;
  const now = Date.now();
  for (const room of rooms.values()) {
    for (const player of room.seats) {
      if (!player?.token) continue;
      const claim = admissions.get(player);
      if (claim?.id === id && now - claim.created < 30000 &&
          claim.owner === (user?.username || null) && claim.session.token === player.token) return claim;
    }
  }
  return null;
}

// An incomplete admission reply can be recovered by a read, never a second
// seat allocation. The temporary receipt goes in a header, not a shareable URL.
export function readAdmission(req, res, rooms, user) {
  const claim = find(rooms, req.headers['x-room-admission'], user);
  // The admission may still be on its way. A lookup miss is a normal read,
  // including after expiry or departure. Never disclose a previous seat.
  json(res, 200, claim?.session ?? { ok: true, found: false }, { 'Cache-Control': 'no-store, private' });
}

export function beginAdmission(res, rooms, user, target, body) {
  const id = body?.deliveryId;
  if (id !== undefined && !valid(id)) return deny(res, 400, '入座编号无效。');
  const key = id && digest([target, body]);
  const claim = id && find(rooms, id, user);
  if (claim) {
    if (claim.key !== key) return deny(res, 409, '入座信息已改变，请重新确认。');
    json(res, 200, claim.session);
    return null;
  }
  return (room, seat, extra = {}) => {
    const player = room.seats[seat];
    const session = { ok: true, roomId: room.id, seat, token: player.token, ...extra };
    if (id) admissions.set(player, { id, key, session, created: Date.now(), owner: user?.username || null });
    json(res, 200, session);
  };
}

// Cache only successful operation fingerprints. Old clients without an ID
// still use the normal seat, phase and turn checks.
export function beginMove(res, player, body, acknowledge) {
  const id = body.deliveryId;
  if (id === undefined) return acknowledge;
  if (!valid(id)) return deny(res, 400, '操作编号无效。');
  const key = digest(body);
  const recent = moves.get(player) || new Map();
  if (recent.has(id)) {
    if (recent.get(id) !== key) return deny(res, 409, '操作内容已改变，请核对牌桌。');
    acknowledge();
    return null;
  }
  return () => {
    recent.set(id, key);
    if (recent.size > 24) recent.delete(recent.keys().next().value);
    moves.set(player, recent);
    acknowledge();
  };
}
