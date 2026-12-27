import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { createRemoteTable } from '../../lib/games/remote-table.js';

export async function tableFixture(t, rules, overrides = {}) {
  let now = 1000;
  const advance = amount => { now += amount; };
  const server = createServer(createRemoteTable(rules, { now: () => now, waitMs: 1500, ...overrides }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function send(options, expected = 200) {
    advance(35);
    const response = await fetch(origin, options);
    const data = await response.json();
    assert.equal(response.status, expected, data.message || 'unexpected HTTP status');
    assert.match(response.headers.get('cache-control'), /no-store/);
    if (expected !== 200) {
      assert.equal(data.table, undefined);
      assert.equal(data.token, undefined);
    }
    return data;
  }
  const post = (body, status) => send({
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body),
  }, status);
  async function enter(input, status, nonce = randomBytes(16).toString('hex')) {
    const data = await post({ ...input, nonce }, status);
    if (!data.table) return data;
    const { code, seat } = data.table;
    const token = data.token;
    assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.match(token, /^[a-f0-9]{40}$/);
    const auth = { code, token };
    return {
      ...auth, seat, first: data.table,
      call: (op, fields = {}, expected) => post({ ...auth, op, ...fields }, expected),
      act: (revision, action, expected) => post({ ...auth, op: 'act', revision, action }, expected),
      read: (version, expected) => send({ headers: {
        'X-Table-Code': code, 'X-Table-Seat': token,
        ...(version === undefined ? {} : { 'X-Table-Version': String(version) }),
      } }, expected),
    };
  }
  async function fill(settings) {
    const seats = [await enter({ op: 'create', settings, name: '发起人' })];
    const code = seats[0].code;
    const count = settings.count + (rules.coordinator ? 1 : 0);
    for (let i = 1; i < count; i++) seats.push(await enter({ op: 'join', code, name: '同学' + i }));
    const { table } = await seats[0].call('start', { revision: 0 });
    assert.equal(table.phase, 'playing');
    return { seats, code, table };
  }
  return { advance, enter, fill, post, send };
}
