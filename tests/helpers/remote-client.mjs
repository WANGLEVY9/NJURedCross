import test from 'node:test';
import assert from 'node:assert/strict';
import { createTableClient } from '../../public/app/games/remote-table.js';
import { createTablePreview } from '../../scripts/preview-game-rooms.mjs';

function clientScope(t, game, respond) {
  const calls = [], reports = [], changes = [], notices = [];
  const storage = new Map();
  const session = { getItem: k => storage.get(k), setItem: (k, val) => storage.set(k, val), removeItem: k => storage.delete(k) };
  for (const [key, value] of Object.entries({ window: new EventTarget(), document: new EventTarget(), sessionStorage: session })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  t.mock.method(Math, 'random', () => 0);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === '/api/telemetry/client') {
      reports.push(JSON.parse(init.body));
      return new Response(null, { status: 204 });
    }
    calls.push({ url, init, body: init.body && JSON.parse(init.body) });
    return respond(init, calls.length);
  });
  const client = createTableClient(game, {
    changed: table => changes.push(table), status: text => notices.push(text), ended: reason => notices.push(reason),
  });
  t.after(() => client.dispose());
  return { client, storage, changes, calls, reports, notices };
}

const code = 'Q7MR2Z';
const token = '123abc04'.repeat(5);
const join = { op: 'join', code, name: '测试昵称甲' };
const table = { code, version: 3, round: 1, revision: 2, state: { role: '测试身份乙' } };
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'x-request-id': '09ef0564-1bcb-47f6-84f0-792c1327f542' } });
function privateReports(reports, game) {
  assert.ok(reports.length);
  for (const report of reports) assert.equal(report.route, '/api/games/' + game + '/room');
  const body = JSON.stringify(reports);
  for (const field of [code, token, join.name, table.state.role, '内部口令', 'X-Table-Seat', 'nonce']) {
    assert.ok(!body.includes(field), 'diagnostic record contains a private field');
  }
}

export function checkRemoteClient(game, settings) {
  test(game + ' 房间限制来源与类型，凭证只通过请求头传送，长轮询可以正常唤醒', async t => {
    const server = createTablePreview();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const origin = 'http://127.0.0.1:' + server.address().port;
    const path = origin + '/api/games/' + game + '/room';
    const post = (body, from = origin, type = 'application/json') => fetch(path, {
      method: 'POST', body: JSON.stringify(body), headers: { origin: from, 'content-type': type },
    });
    const body = { op: 'create', settings, nonce: '56403f'.repeat(5) + 'af' };
    assert.equal((await post(body, 'https://example.invalid')).status, 403);
    assert.equal((await post(body, origin, 'text/plain')).status, 403);
    assert.equal((await post({ ...body, name: 'x'.repeat(16400) })).status, 413);
    const first = await post(body);
    assert.equal(first.status, 200);
    const { table: current, token: own } = await first.json();
    const headers = { 'X-Table-Code': current.code, 'X-Table-Seat': own, 'X-Table-Version': String(current.version) };
    const pending = fetch(path, { headers });
    const auth = { code: current.code, token: own };
    const chat = { op: 'chat', text: '新消息', ...auth, moveId: 'ab'.repeat(16) };
    const confirmed = await (await post(chat)).json();
    assert.equal(confirmed.table.receipt, chat.moveId);
    assert.deepEqual(await (await post(chat)).json(), confirmed);
    assert.equal((await post({ ...chat, text: '不同的发言' })).status, 409);
    assert.equal((await post({ ...chat, moveId: 'invalid' })).status, 400);
    const response = await pending;
    const data = await response.json();
    assert.match(response.headers.get('cache-control'), /no-store/);
    assert.equal(data.table.messages[0].text, '新消息');
    assert.equal(data.table.messages.length, 1);
    assert.equal(data.table.receipt, chat.moveId);
    assert.ok(!JSON.stringify(data).includes(own));
    assert.equal((await post({ op: 'close', round: 0, ...auth })).status, 200);
    assert.equal((await fetch(path, { headers })).status, 410);
  });

  test(game + ' 牌桌已同步本人操作时不再等待迟到的写入响应', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let moveId;
    const { client, calls } = clientScope(t, game, (init, i) => {
      if (i === 1) return reply({ ok: true, table, token });
      if (init.method === 'POST') {
        moveId = JSON.parse(init.body).moveId;
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
        });
      }
      return reply({ ok: true, table: { ...table, version: 4, receipt: moveId } });
    });
    await client.enter(join);
    const writing = client.post('chat', { text: '新消息' });
    assert.equal(client.busy, true);
    t.mock.timers.tick(1);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(client.current.version, 4);
    assert.equal(client.busy, false);
    await writing;
    assert.equal(calls.length, 3);
    assert.equal(calls[2].init.headers['X-Table-Version'], '3');
  });

  test(game + ' 回包丢失时只读回本人回执，下一次操作使用新编号', async t => {
    const ids = [];
    const { client, calls, reports, storage } = clientScope(t, game, (init, i) => {
      if (i === 1) return reply({ ok: true, table, token });
      if (init.method === 'POST') {
        const { moveId } = JSON.parse(init.body);
        assert.match(moveId, /^[a-f0-9]{32}$/);
        ids.push(moveId);
        throw new Error('连接中断');
      }
      assert.equal(init.headers['X-Table-Seat'], token);
      assert.equal(init.headers['X-Table-Version'], undefined);
      return reply({ ok: true, table: { ...table, receipt: ids.at(-1), version: 3 + ids.length } });
    });
    await client.enter(join);
    await client.post('act', { action: { type: 'vote' } });
    await client.post('chat', { text: '内部口令' });
    assert.equal(client.current.version, 5);
    assert.equal(new Set(ids).size, 2);
    assert.deepEqual(calls.slice(1).map(c => c.init.method), ['POST', 'GET', 'POST', 'GET']);
    for (const id of ids) assert.ok(!JSON.stringify([reports, ...storage.values()]).includes(id));
    privateReports(reports, game);
  });

  test(game + ' 网络中断只重试入座，动作不重放，恢复时拒收迟到快照', async t => {
    const { client, calls, storage, changes, reports } = clientScope(t, game, (init, i) => {
      if (i === 1 || i === 3) throw new Error('内部口令');
      if (i === 4) return reply({ ok: true, table: { ...table, version: 2 } });
      return reply({ ok: true, table, token });
    });
    await client.enter(join);
    assert.equal(calls[0].body.nonce, calls[1].body.nonce);
    assert.deepEqual(JSON.parse([...storage.values()][0]), { code, token });
    await assert.rejects(client.post('act', { action: { type: 'test', text: '内部口令' } }));
    assert.equal(calls.length, 4);
    assert.equal(calls[3].init.method, 'GET');
    assert.equal(calls.filter(c => c.body?.op === 'act').length, 1);
    await client.post('chat', { text: '内部口令' });
    assert.equal(changes.length, 1);
    assert.equal(client.current.version, 3);
    client.stop();
    await client.enter();
    assert.equal(calls.at(-1).init.headers['X-Table-Seat'], token);
    assert.equal(calls.at(-1).url, '/api/games/' + game + '/room');
    client.forget();
    assert.equal(storage.size, 0);
    assert.ok(reports.some(r => r.outcome === 'network'));
    assert.ok(reports.some(r => r.outcome === 'success'));
    privateReports(reports, game);
  });

  test(game + ' 房间写入超时、拒绝和退出均不会留下延迟回调或暴露请求内容', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const { client, calls, reports, changes } = clientScope(t, game, (init, i) => {
      if (i === 1) return reply({ ok: true, table, token });
      if (i === 2) return reply({ ok: false, message: '内部口令' }, 409);
      return new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
      });
    });
    await client.enter(join);
    await assert.rejects(client.post('chat'), { status: 409 });
    const pending = assert.rejects(client.post('act', { action: { type: 'vote' } }), /超时/);
    t.mock.timers.tick(8600);
    await pending;
    assert.equal(calls.filter(c => c.body?.op === 'act').length, 1);
    const writing = client.post('act', { action: { type: 'vote' } });
    client.dispose();
    await writing;
    const total = calls.length;
    t.mock.timers.tick(60000);
    assert.equal(calls.length, total);
    assert.equal(client.current, null);
    assert.equal(changes.length, 1);
    assert.ok(reports.some(r => r.outcome === 'http' && r.status === 409));
    assert.ok(reports.some(r => r.outcome === 'timeout'));
    privateReports(reports, game);
  });
}
