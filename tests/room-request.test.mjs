import test from 'node:test';
import assert from 'node:assert/strict';
import { roomRequest } from '../public/app/games/room-request.js';

const endpoint = '/api/games/demo/rooms';
const session = { ok: true, roomId: 'ABCD', token: 'synthetic', seat: 0 };

function delayed(t, available) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  const calls = [];
  let deliver;
  async function send(path, init) {
    calls.push({ path, init });
    if (init.method === 'GET') return available ? session : { ok: true, pending: true };
    return new Promise((resolve, reject) => {
      deliver = resolve;
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    });
  }
  return { calls, controller, send, deliver: () => deliver(session) };
}

test('座位已分配时不用等到连接超时，不重发建房请求', async t => {
  const service = delayed(t, true);
  const { controller, calls } = service;
  const result = roomRequest(service.send, endpoint, endpoint, { name: '合成昵称' }, controller);
  t.mock.timers.tick(1799);
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  assert.equal(await result, session);
  assert.equal(controller.signal.aborted, true);
  assert.deepEqual(calls.map(c => c.init.method), ['POST', 'GET']);
  const id = calls[0].init.body.deliveryId;
  assert.match(id, /^[a-f0-9]{32}$/);
  assert.equal(calls[1].init.headers['X-Room-Admission'], id);
  assert.equal(calls[1].path, endpoint);
});

test('提前查询时还未分配座位，原入座请求仍可成功', async t => {
  const service = delayed(t, false);
  const { controller, calls } = service;
  const result = roomRequest(service.send, endpoint, endpoint + '/ABCD/join', {}, controller);
  t.mock.timers.tick(1800);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(controller.signal.aborted, false);
  service.deliver();
  assert.equal(await result, session);
  assert.equal(calls.length, 2);
});

test('离开页面取消查询，游戏动作不自动重放也不查询入座', async t => {
  const service = delayed(t, true);
  const { controller, calls } = service;
  const leaving = roomRequest(service.send, endpoint, endpoint, {}, controller);
  controller.abort();
  await assert.rejects(leaving, { name: 'AbortError' });
  const move = roomRequest(service.send, endpoint, endpoint + '/ABCD/action', { type: 'start' }, new AbortController());
  t.mock.timers.tick(30000);
  assert.deepEqual(calls.map(c => c.init.method), ['POST', 'POST']);
  assert.notEqual(calls[0].init.body.deliveryId, calls[1].init.body.deliveryId);
  service.deliver();
  await move;
});
