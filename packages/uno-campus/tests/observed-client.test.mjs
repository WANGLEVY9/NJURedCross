import assert from 'node:assert/strict';
import test from 'node:test';
import { joinRoom, Room } from '../public/app/games/uno/client.js';

const auth = { roomId: 'G4QX', token: 'temporary-test-credential', seat: 0 };
const actor = '临时昵称不会上传';
const requestId = '12345678-abcd-4123-8acb-000000000123';
const response = (payload, status = 200) => new Response(JSON.stringify(payload), {
  status, headers: { 'Content-Type': 'application/json', 'x-request-id': requestId },
});
function capture(t, respond) {
  const reports = [], calls = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else delete globalThis.window;
  });
  // Take every fast-success sample. Production retains the shared sampling budget.
  t.mock.method(Math, 'random', () => 0);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === '/api/telemetry/client') {
      reports.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
    }
    calls.push({ url, init });
    return respond(url, init);
  });
  return { calls, reports };
}
function privateFieldsAbsent(values) {
  const serialized = JSON.stringify(values);
  for (const secret of [actor, auth.roomId, auth.token, 'seat=', 'token=', 'sdp-description', 'not-for-logs']) {
    assert.ok(!serialized.includes(secret), '诊断数据不应保留业务字段');
  }
}

test('入座、动作和轮询使用相同请求追踪，诊断数据移除房间码、凭证、昵称与信令', async t => {
  const { calls, reports } = capture(t, url => {
    if (url.includes('/state?')) return response({ ok: true, unchanged: true });
    return response({ ok: true, ...auth });
  });
  assert.deepEqual(await joinRoom(actor, auth.roomId), auth);
  const room = new Room(auth, () => {}, () => {}, assert.fail);
  await room.send('rtc', { description: 'sdp-description' });
  await room.poll();
  assert.equal(calls.length, 3);
  assert.equal(reports.length, 3);
  assert.ok(calls[2].url.includes(auth.token));
  assert.deepEqual(reports.map(event => event.method), ['POST', 'POST', 'GET']);
  for (const [index, report] of reports.entries()) {
    assert.equal(report.outcome, 'success');
    assert.equal(report.status, 200);
    assert.equal(report.requestId, requestId);
    assert.match(report.clientTrace, /^[0-9a-f-]{36}$/i);
    assert.equal(report.clientTrace, calls[index].init.headers['X-Client-Trace-ID']);
    assert.ok(report.durationMs >= 0 && report.headersMs >= 0);
    assert.match(report.route, /^\/api\/games\/uno\/rooms\/:id\//);
  }
  assert.equal(new Set(reports.map(event => event.clientTrace)).size, 3);
  privateFieldsAbsent(reports);
});

test('拒绝请求时保留状态供重连判断，不在错误对象或遥测内携带 URL 和原始回复', async t => {
  const { calls, reports } = capture(t, () => response({
    ok: false, message: '房间不存在', detail: 'not-for-logs',
  }, 404));
  await assert.rejects(joinRoom(actor, auth.roomId), error => {
    assert.equal(error.status, 404);
    assert.equal(error.message, '房间不存在');
    privateFieldsAbsent(error);
    return true;
  });
  assert.equal(calls.length, 1);
  assert.equal(reports[0].outcome, 'http');
  assert.equal(reports[0].status, 404);
  privateFieldsAbsent(reports);
});

test('未到达服务器的断网请求也能记录，写入动作不自动重放', async t => {
  const { calls, reports } = capture(t, () => { throw new Error('not-for-logs'); });
  await assert.rejects(joinRoom(actor), /暂时连不上房间/);
  assert.equal(calls.length, 1);
  assert.equal(reports[0].outcome, 'network');
  assert.equal(reports[0].status, 0);
  privateFieldsAbsent(reports);
});

test('6600 毫秒房间截止时间只中断一次，统一入口将其记作超时而非用户取消', async t => {
  const { calls, reports } = capture(t, (_url, { signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  // Simulate the actual deadline deterministically without making every CI job wait 6.6 seconds.
  let expire;
  const normalTimer = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...rest) => {
    if (ms !== 6600) return normalTimer(fn, ms, ...rest);
    expire = fn;
    return undefined;
  });
  const pending = joinRoom(actor, auth.roomId);
  assert.equal(typeof expire, 'function');
  assert.equal(calls.length, 1);
  expire();
  await assert.rejects(pending, /连接房间超时/);
  assert.equal(calls[0].init.signal.reason.name, 'TimeoutError');
  assert.equal(reports.length, 1);
  assert.equal(reports[0].outcome, 'timeout');
  assert.equal(reports[0].status, 0);
  privateFieldsAbsent(reports);
});

function streaming(t) {
  const { reports } = capture(t, assert.fail);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  class Stream extends EventTarget {
    static CONNECTING = 0;
    readyState = 0;
    open() { this.readyState = 1; this.onopen?.(); }
    retry() { this.readyState = 0; this.onerror?.(); }
    close() { this.readyState = 2; }
    state(version, id = requestId, extra = {}) {
      const data = JSON.stringify({ ...auth, version, seats: [{name: actor}], ...extra });
      this.dispatchEvent(new MessageEvent('state', { data, lastEventId: id }));
    }
  }
  globalThis.window.EventSource = Stream;
  const updates = [];
  const room = new Room(auth, v => updates.push(v.version), () => {}, assert.fail);
  const poll = t.mock.method(room, 'poll', () => {});
  room.listen();
  return { room, stream: room.stream, reports, updates, poll };
}

test('只有首条有效状态才能确认实时连接，重连换用新的请求编号，重复版本不重复渲染', t => {
  const { room, stream, reports, updates, poll } = streaming(t);
  stream.open();
  assert.equal(room.ready, false);
  assert.deepEqual(reports, []);
  stream.state(1);
  stream.state(2);
  assert.equal(room.ready, true);
  stream.retry();
  assert.equal(room.ready, false);
  assert.ok(poll.mock.callCount() > 0);
  stream.open();
  const nextId = '12345678-abcd-4123-8acb-000000000124';
  stream.state(2, nextId);
  stream.state(3, nextId);
  t.mock.timers.tick(10000);
  assert.deepEqual(updates, [1, 2, 3]);
  assert.deepEqual(reports.map(r => [r.outcome, r.requestId, r.status]), [
    ['success', requestId, 200], ['success', nextId, 200],
  ]);
  assert.ok(reports.every(r => r.route === '/api/games/uno/rooms/:id/events'));
  privateFieldsAbsent(reports);
});

test('实时握手超时或只打开无状态均保持轮询，迟到的状态仍能同步且不重复计时', t => {
  const { room, stream, reports, updates } = streaming(t);
  t.mock.timers.tick(6599);
  assert.deepEqual(reports, []);
  t.mock.timers.tick(1);
  assert.equal(room.ready, false);
  stream.retry();
  stream.open();
  t.mock.timers.tick(6600);
  assert.equal(room.ready, false);
  stream.state(3);
  assert.equal(room.ready, true);
  assert.deepEqual(updates, [3]);
  assert.deepEqual(reports.map(r => r.outcome), ['timeout', 'timeout']);
  privateFieldsAbsent(reports);
});

test('实时握手网络失败、无效首帧与主动离线分别计时，失效连接不再影响当前牌局', t => {
  const { room, stream, reports, updates } = streaming(t);
  stream.retry();
  stream.open();
  stream.state(1, auth.token, { seat: 2 });
  assert.equal(room.ready, false);
  room.listen();
  stream.state(2);
  room.disconnect();
  t.mock.timers.tick(10000);
  assert.deepEqual(updates, []);
  assert.deepEqual(reports.map(r => r.outcome), ['network', 'incomplete', 'aborted']);
  privateFieldsAbsent(reports);
});

test('关闭服务端监控时仍能同步，构造连接失败仅记录网络结果并保留轮询', t => {
  const { room, stream, reports, updates } = streaming(t);
  stream.state(1, '');
  assert.equal(room.ready, true);
  assert.deepEqual(updates, [1]);
  globalThis.window.EventSource = class {
    constructor() { throw new Error('not-for-logs'); }
  };
  room.listen();
  t.mock.timers.tick(10000);
  assert.equal(room.ready, false);
  assert.deepEqual(reports.map(r => r.outcome), ['success', 'network']);
  assert.ok(reports.every(r => r.requestId === undefined));
  privateFieldsAbsent(reports);
});

test('实时流首帧后卡住时用心跳里的版本补齐状态，版本一致不发额外请求', async t => {
  const { calls } = capture(t, url => {
    if (url.includes('/state?')) return response({ ok: true, roomId: auth.roomId, seat: 0, version: 8, seats: [] });
    return response({ ok: true, version: 8 });
  });
  const updates = [];
  const room = new Room(auth, v => updates.push(v.version), () => {}, assert.fail);
  room.accept({ roomId: auth.roomId, version: 7 });
  room.ready = true;
  await room.send('ping');
  assert.deepEqual(updates, [7, 8]);
  assert.equal(room.ready, false);
  assert.match(calls[1].url, /&version=7$/);
  await room.send('ping');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map(c => c.init.method), ['POST', 'GET', 'POST']);
});

test('入座回包中断后只读取一次回执，不把临时编号写入日志', async t => {
  const { calls, reports } = capture(t, (_path, init) => init.method === 'POST'
    ? new Response('{"ok":', { headers: { 'Content-Type': 'application/json' } })
    : response({ ok: true, ...auth }));
  assert.deepEqual(await joinRoom(actor, auth.roomId), auth);
  assert.deepEqual(calls.map(c => c.init.method), ['POST', 'GET']);
  const { deliveryId } = JSON.parse(calls[0].init.body);
  assert.match(deliveryId, /^[a-f0-9]{32}$/);
  assert.equal(calls[1].url, '/api/games/uno/rooms');
  assert.equal(calls[1].init.headers['X-Room-Admission'], deliveryId);
  assert.deepEqual(reports.map(r => r.outcome), ['incomplete', 'success']);
  assert.ok(!JSON.stringify(reports).includes(deliveryId));
  privateFieldsAbsent(reports);
});
