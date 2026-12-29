import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { createInterface } from 'node:readline';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

let child, origin;
const events = [];
let stderr = '';

before(async () => {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  origin = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.mjs', `--port=${port}`], {
    cwd: new URL('../', import.meta.url),
    env: {
      ...process.env, PLATFORM_TELEMETRY: 'true',
      // A local preview must ignore even a preconfigured media server.
      UNO_RTC_ICE_JSON: '[{"urls":"stun:relay.example.test"}]',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines = createInterface({ input: child.stdout });
  let listening = false;
  lines.on('line', line => {
    if (line.startsWith('{')) events.push(JSON.parse(line));
    if (line.includes(origin)) listening = true;
  });
  child.stderr.on('data', data => { stderr += data; });
  for (let i = 0; i < 200 && !listening && child.exitCode === null; i++) await sleep(50);
  assert.ok(listening, stderr || 'Preview did not start');
});

after(async () => {
  if (child && child.exitCode === null) {
    const done = once(child, 'exit');
    child.kill();
    await done;
  }
});

async function request(path, options = {}) {
  return fetch(origin + path, { signal: AbortSignal.timeout(6000), ...options });
}

async function traceFor(response) {
  const requestId = response.headers.get('x-request-id');
  assert.ok(requestId);
  for (let i = 0; i < 100; i++) {
    const record = events.find(e => e.type === 'http' && e.requestId === requestId);
    if (record) return record;
    await sleep(20);
  }
  assert.fail('Missing HTTP completion event');
}

test('预览页和房间接口分别声明同源语音权限及禁止录音', async () => {
  const page = await request('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('permissions-policy'), /microphone=\(self\)/);
  assert.match(await page.text(), /南小红 UNO/);
  assert.equal((await traceFor(page)).status, 200);
  const config = await request('/api/games/uno/config');
  assert.match(config.headers.get('permissions-policy'), /microphone=\(\)/);
  assert.deepEqual((await config.json()).iceServers, []);
});

test('原图来自主仓库，牌桌不提供平台脚本和源码', async () => {
  const path = '/assets/uno/back.webp';
  const card = await request(path);
  assert.equal(card.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await card.arrayBuffer()),
    await readFile(new URL('../../../public' + path, import.meta.url)));
  for (const url of ['/app/portal/pages/uno.js', '/server.mjs', '/lib/invitation.js']) {
    const missing = await request(url);
    assert.equal(missing.status, 404);
    await missing.text();
    assert.equal((await traceFor(missing)).status, 404);
  }
});

test('按需播放支持读取文件前段、缓存校验和越界响应', async () => {
  const path = '/assets/uno/voice-en.wav';
  const part = await request(path, { headers: { Range: 'bytes=0-43' } });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 44);
  const cached = await request(path, { headers: { 'If-None-Match': part.headers.get('etag') } });
  assert.equal(cached.status, 304);
  const pastEnd = await request(path, { headers: { Range: 'bytes=999999999-' } });
  assert.equal(pastEnd.status, 416);
  await pastEnd.text();
});

test('房间事件超时中断后释放连接，日志不保留昵称、房间码和席位凭证', async () => {
  const name = '校园试听测试';
  const open = await request('/api/games/uno/rooms', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
  });
  const { roomId, seat, token } = await open.json();
  assert.ok(roomId && token);
  const path = `/api/games/uno/rooms/${roomId}/events?` + new URLSearchParams({ seat, token });
  const signal = AbortSignal.timeout(2200);
  const stream = await request(path, { signal });
  assert.equal(stream.status, 200);
  const reader = stream.body.getReader();
  let first = '';
  while (!first.includes('event: state')) {
    const { done, value } = await reader.read();
    assert.equal(done, false);
    first += new TextDecoder().decode(value);
  }
  const id = stream.headers.get('x-request-id');
  assert.match(id, /^[a-f0-9-]{36}$/);
  assert.ok(first.includes('id: ' + id + '\n'));
  await assert.rejects(async () => {
    while (!(await reader.read()).done) { /* ignore additional state frames */ }
  }, error => signal.aborted && ['TimeoutError', 'AbortError'].includes(error.name));
  const log = await traceFor(stream);
  assert.equal(log.aborted, true);
  assert.ok(log.durationMs > 0);
  const all = JSON.stringify(events) + stderr;
  for (const secret of [name, '/' + roomId, token, 'token=', 'seat=']) assert.ok(!all.includes(secret));
});

test('只开放共享规则及请求依赖，HTTP 响应与仓库对应文件逐字节相同', async () => {
  for (const url of ['/shared/src/uno.js', '/public/app/games/uno/engine.js', '/public/app/games/uno/ai.js',
    '/public/app/games/uno/hand-sort.js', '/public/app/games/room-request.js', '/public/app/core/api.js', '/public/app/core/telemetry.js',
    '/public/app/shared/telemetry-route.js']) {
    const result = await request(url);
    assert.equal(result.status, 200);
    const file = url.startsWith('/shared/') ? '../..' + url : '../../..' + url;
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), await readFile(new URL(file, import.meta.url)));
  }
  for (const url of ['/shared/src/index.js', '/public/app/games/uno/client.js', '/public/index.html', '/app/games/uno/engine.js']) {
    const result = await request(url);
    assert.equal(result.status, 404);
    await result.text();
  }
});

test('统一遥测入口只接收合法耗时并二次脱敏，不保存请求原文', async () => {
  const clientTrace = '92345678-abcd-4123-8acb-000000000123';
  const response = await request('/local-info', { headers: { 'X-Client-Trace-ID': clientTrace } });
  await response.text();
  const http = await traceFor(response);
  assert.equal(http.clientTrace, clientTrace);
  const report = body => request('/api/telemetry/client', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body),
  });
  const data = {
    requestId: http.requestId, clientTrace, method: 'GET', status: 0, durationMs: 6600,
    route: '/api/games/uno/rooms/QZ6X/state?seat=0&token=test-room-secret',
    phase: 'api', outcome: 'timeout', message: 'private-transport-message',
  };
  assert.equal((await report(data)).status, 204);
  const invalid = await report({ ...data, durationMs: -1 });
  assert.equal(invalid.status, 400);
  await invalid.text();
  for (let i = 0; i < 50 && !events.some(event => event.type === 'browser'); i++) await sleep(20);
  const records = events.filter(event => event.type === 'browser' && event.clientTrace === clientTrace);
  assert.equal(records.length, 1);
  assert.equal(records[0].route, '/api/games/uno/rooms/:id/state');
  assert.equal(records[0].requestId, http.requestId);
  assert.equal(records[0].outcome, 'timeout');
  assert.equal(records[0].durationMs, 6600);
  assert.doesNotMatch(JSON.stringify(events) + stderr, /QZ6X|test-room-secret|private-transport-message/);
});
