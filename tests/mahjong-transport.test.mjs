import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { openEventStream } from '../public/app/core/api.js';
import { MahjongClient } from '../public/app/games/mahjong/online.js';

// Deliberately invalid placeholders, only consumed by mocks. No actual room, player or credential.
const room = 'SYNTHETIC_ROOM_PLACEHOLDER';
const token = 'SYNTHETIC_TOKEN_PLACEHOLDER';
const name = 'SYNTHETIC_NICKNAME_PLACEHOLDER';
const endpoint = 'rooms/' + room + '/';
const query = '?seat=SYNTHETIC_SEAT_PLACEHOLDER&token=' + token;
const url = '/api/games/mahjong/' + endpoint + 'events' + query;

// Keep the telemetry receiver separate from the simulated game service.
function browser(t, service) {
  const records = [];
  const previous = globalThis.window;
  globalThis.window = { setTimeout, clearTimeout };
  t.after(() => {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  });
  t.mock.method(Math, 'random', () => 0);
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    if (path !== '/api/telemetry/client') return service(path, options);
    records.push(JSON.parse(options.body));
    return new Response(null, { status: 204 });
  });
  return records;
}
function check(records, expected) {
  assert.deepEqual(records.map(r => r.outcome), expected);
  for (const r of records) {
    assert.ok(r.route.startsWith('/api/games/mahjong/'));
    for (const secret of [room, token, name, '?', 'token=', 'seat=', 'secret-message']) {
      assert.equal(JSON.stringify(r).includes(secret), false);
    }
  }
}

test('room reads, actions and failures use the shared transport without sending room details', async t => {
  const records = browser(t, (path, init) => {
    if (init.method === 'POST') {
      assert.equal(JSON.parse(init.body).name, name);
      return Response.json({ ok: false, message: 'secret-message' }, { status: 403 });
    }
    assert.ok(path.endsWith(query));
    return Response.json({ ok: true, roomId: room, token, name });
  });
  const client = new MahjongClient();
  assert.equal((await client.request(endpoint + 'state' + query)).roomId, room);
  await assert.rejects(client.request(endpoint + 'action', { token, name }), { status: 403 });
  assert.equal(client.requests.size, 0);
  check(records, ['success', 'http']);
});

test('SSE handshake records one outcome per stream and closes on abort, including slow connections', async t => {
  const records = browser(t);
  class Stream extends EventTarget {
    constructor(path) { super(); assert.equal(path, url); }
    close() { this.closed = true; }
  }
  for (const event of ['open', 'error', 'timeout', 'abort']) {
    const controller = new AbortController();
    const source = openEventStream(url, { signal: controller.signal, EventSourceImpl: Stream, timeoutMs: 1 });
    if (event === 'timeout') await delay(12);
    else if (event !== 'abort') source.dispatchEvent(new Event(event));
    controller.abort();
    assert.equal(source.closed, true);
    source.dispatchEvent(new Event('open'));
  }
  assert.throws(() => openEventStream(url, { EventSourceImpl: class {
    constructor() { throw new Error('secret-message'); }
  } }), /secret-message/);
  check(records, ['success', 'network', 'timeout', 'aborted', 'network']);
});
