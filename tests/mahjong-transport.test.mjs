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

test('SSE 首帧到达才成功，连接失败、超时与取消各上报一次', async t => {
  const records = browser(t);
  class Stream extends EventTarget {
    constructor(path) { super(); assert.equal(path, url); }
    close() { this.closed = true; }
  }
  for (const event of ['state', 'error', 'timeout', 'abort']) {
    const controller = new AbortController();
    const states = [];
    const source = openEventStream(url, {
      signal: controller.signal, EventSourceImpl: Stream, timeoutMs: 1, onState: view => states.push(view),
    });
    const count = records.length;
    source.dispatchEvent(new Event('open'));
    assert.equal(records.length, count);
    if (event === 'timeout') await delay(12);
    if (event === 'error') source.dispatchEvent(new Event('error'));
    if (event === 'state' || event === 'timeout') {
      source.dispatchEvent(new MessageEvent('state', { data: '{"version":1}' }));
      assert.deepEqual(states, [{ version: 1 }], '观测超时仍能接收迟到的状态');
    }
    controller.abort();
    assert.equal(source.closed, true);
    source.dispatchEvent(new MessageEvent('state', { data: '{"version":2}' }));
  }
  assert.throws(() => openEventStream(url, { EventSourceImpl: class {
    constructor() { throw new Error('secret-message'); }
  } }), /secret-message/);
  check(records, ['success', 'network', 'timeout', 'aborted', 'network']);
});

test('自动重连后用新编号记录首个有效状态，轮询先到不重复渲染，数据无效时不上报成功', t => {
  const seen = [];
  const before = { document: globalThis.document, EventSource: globalThis.EventSource };
  globalThis.document = { hidden: true, addEventListener() {}, removeEventListener() {} };
  globalThis.EventSource = class extends EventTarget {
    readyState = 0;
    close() { this.readyState = 2; }
  };
  const client = new MahjongClient({ onState: view => seen.push(view.version) });
  t.after(() => {
    client.close();
    for (const [key, previous] of Object.entries(before)) {
      if (previous === undefined) delete globalThis[key];
      else globalThis[key] = previous;
    }
  });
  const reports = browser(t);
  let poll;
  globalThis.window.setTimeout = (tick, ms) => { poll = { tick, ms }; };
  client.session = { roomId: room, seat: 0, token };
  client.connect();
  const source = client.source;
  const frame = { roomId: room, seat: 0, version: 1, phase: 'lobby', seats: [{ name }] };
  const first = '12345678-abcd-4123-8acb-000000000123';
  const next = '12345678-abcd-4123-8acb-000000000124';
  function send(data, lastEventId) {
    source.dispatchEvent(new MessageEvent('state', { data, lastEventId }));
  }
  function reconnect() {
    source.readyState = 0;
    source.dispatchEvent(new Event('error'));
    source.readyState = 1;
    source.dispatchEvent(new Event('open'));
  }
  source.readyState = 1;
  source.dispatchEvent(new Event('open'));
  poll.tick();
  assert.equal(poll.ms, 2400, '仅收到响应头时保持快速轮询');
  client.apply(frame, client.generation); // 后备轮询先到。
  assert.equal(reports.length, 0);
  send(JSON.stringify(frame), first);
  poll.tick();
  assert.equal(poll.ms, 10000);
  send(JSON.stringify({ ...frame, version: 2 }), first);
  reconnect();
  assert.equal(poll.ms, 2400);
  send(JSON.stringify({ ...frame, version: 3 }), next);
  assert.deepEqual(reports.map(r => r.requestId), [first, next]);
  check(reports, ['success', 'success']);
  reconnect();
  send(JSON.stringify({ ...frame, seat: 2, version: 4 }), token);
  reconnect();
  send('secret-message', name);
  reconnect();
  client.disconnect();
  send(JSON.stringify({ ...frame, version: 5 }), next);
  check(reports, ['success', 'success', 'incomplete', 'incomplete', 'aborted']);
  assert.deepEqual(seen, [1, 2, 3]);
});

test('上一间房的离席回执晚到时，不能清除刚加入的新房间', async t => {
  browser(t);
  const client = new MahjongClient();
  let resolve;
  client.session = { roomId: 'AAAA', seat: 0, token };
  client.view = { phase: 'lobby' };
  client.request = path => path.endsWith('/leave')
    ? new Promise(done => { resolve = done; })
    : Promise.resolve({ roomId: 'BBBB', seat: 1, token });
  const pending = client.leave();
  await client.join('BBBB', name);
  client.view = { roomId: 'BBBB', phase: 'lobby' };
  resolve({ keepSeat: false });
  await pending;
  assert.equal(client.session?.roomId, 'BBBB');
  assert.equal(client.view?.roomId, 'BBBB');
});

test('取消切换或新房加入失败时仍能取回原座位', async t => {
  browser(t, () => Response.json({ ok:false, message:'已满' }, { status:409 }));
  const client = new MahjongClient();
  const session = { roomId:'AAAA', seat:1, token };
  client.session = session;
  globalThis.window.confirm = () => false;
  assert.equal(client.holdsSeat('aaaa'), true);
  assert.equal(client.holdsSeat('BBBB'), false);
  assert.equal(client.confirmSwitch(), false);
  globalThis.window.confirm = () => true;
  assert.equal(client.confirmSwitch(), true);
  await assert.rejects(client.join('BBBB', name), /已满/);
  assert.equal(client.session, session);
});

test('入座响应中断时查回原凭证，只提交一次，日志不含临时编号', async t => {
  const calls = [];
  const records = browser(t, (path, options) => {
    calls.push([path, options]);
    if (options.method === 'POST') return new Response('{"ok":', { headers: { 'Content-Type': 'application/json' } });
    return Response.json({ ok: true, roomId: room, seat: 2, token });
  });
  const client = new MahjongClient();
  assert.equal((await client.join(room, name)).seat, 2);
  assert.deepEqual(calls.map(([, o]) => o.method), ['POST', 'GET']);
  const { deliveryId } = JSON.parse(calls[0][1].body);
  assert.match(deliveryId, /^[a-f0-9]{32}$/);
  assert.equal(calls[1][0], '/api/games/mahjong/rooms');
  assert.equal(calls[1][1].headers['X-Room-Admission'], deliveryId);
  assert.ok(!JSON.stringify(records).includes(deliveryId));
  check(records, ['incomplete', 'success']);
});
