import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

// Exercise the production TS boundary on Node 22+ without a browser, bundler or
// site credentials. A stub replaces the transport, not the cache or timeouts.
function moduleUnderTest(name, globals = {}, imports = {}) {
  const source = readFileSync(new URL('../web/lib/' + name + '.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, require: id => imports[id], structuredClone, performance, AbortController, DOMException,
    Response, TextDecoder, setTimeout, clearTimeout, crypto: globalThis.crypto, ...globals,
  });
  return exports;
}
const events = '/api/public/events';
const stats = '/api/public/overview?view=stats';
const capabilities = '/api/public/warmth/capabilities';
const data = n => ({ ok: true, events: [{ id: n }] });

test('a prefetch and navigation share one GET, the snapshot is immutable to consumers and expires', async () => {
  let now = 0, calls = 0;
  const read = moduleUnderTest('public-reads', { window: {} }).createPublicReads(() => now);
  const load = async () => data(++calls);
  const [first, second] = await Promise.all([read.get(events, load), read.get(events, load)]);
  first.events[0].id = 20;
  assert.deepEqual(second, data(1));
  second.events.length = 0;
  assert.deepEqual(read.peek(events), data(1));
  now = 9999;
  assert.deepEqual(await read.get(events, load), data(1));
  now = 10000;
  assert.equal(read.peek(events), null);
  assert.deepEqual(await read.get(events, load), data(2));
  assert.equal(calls, 2);
});

test('refresh or write detaches an older response without letting it refill or delete the new snapshot', async () => {
  for (const fresh of [true, false]) {
    const read = moduleUnderTest('public-reads', { window: {} }).publicReads;
    const previous = Promise.withResolvers();
    const old = read.get(events, () => previous.promise);
    if (!fresh) read.clear();
    const next = await read.get(events, async () => data(2), fresh);
    previous.resolve(data(1));
    await old;
    assert.deepEqual(read.peek(events), next);
  }
});

test('no SSR, private, arbitrary query, incomplete payload or failure is ever saved', async () => {
  const ssr = moduleUnderTest('public-reads').publicReads;
  await ssr.get(events, async () => data(1));
  assert.equal(ssr.peek(events), null);
  const read = moduleUnderTest('public-reads', { window: {} }).publicReads;
  for (const path of ['/api/portal/me', '/api/auth/session', '/api/public/warmth/blessings/mine',
    '/api/public/warmth/blessings/delivered', '/api/public/events?campus=x', '/api/public/events/record',
    '/api/public/workflow/events', '/api/public/materials/catalog']) {
    let calls = 0;
    const load = async () => data(++calls);
    await Promise.all([read.get(path, load), read.get(path, load)]);
    assert.equal(calls, 2);
    assert.equal(read.peek(path), null);
  }
  for (const [path, value] of [[events, {}], [events, { ok: false }], [stats, { ok: true, partial: true, stats: {} }],
    [capabilities, { ok: true, birthday: {} }]]) {
    await read.get(path, async () => value);
    assert.equal(read.peek(path), null);
  }
  await assert.rejects(read.get(events, async () => { throw new Error('offline'); }), /offline/);
  assert.equal(read.peek(events), null);
  assert.deepEqual(await read.get(events, async () => data(3)), data(3));
});

function setup(fetch, clock = {}) {
  const window = {};
  const spans = [];
  const cache = moduleUnderTest('public-reads', { window });
  const api = moduleUnderTest('api', { window, fetch, ...clock }, {
    './public-reads': cache,
    '@njuredcross/shared/abort-signals': { combineSignals: signals => AbortSignal.any(signals) },
    './telemetry': { reportTiming: span => spans.push(span) },
  });
  return { api, spans, cache: cache.publicReads };
}

test('actual API boundary preserves telemetry, bypasses custom requests, clears on session transitions and writes', async () => {
  let calls = 0;
  const { api, spans, cache } = setup(async () => Response.json(data(++calls)));
  await Promise.all([api.request(events), api.request(events)]);
  assert.equal(calls, 1);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].outcome, 'success');
  await api.request(events, { signal: new AbortController().signal });
  await api.request(events, { headers: { 'x-test': '1' } });
  assert.equal(calls, 3);
  api.setSession({ user: { username: 'example' }, csrfToken: 'csrf' });
  assert.equal(cache.peek(events), null);
  await api.request(events);
  api.setSession({ user: { username: 'example' }, csrfToken: 'csrf' });
  await api.request(events);
  assert.equal(calls, 4);
  await api.request('/api/public/events/x/registrations', { method: 'POST', body: {} });
  assert.equal(cache.peek(events), null);
  await api.request(events);
  api.clearSession();
  assert.equal(cache.peek(events), null);
  assert.equal(calls, 6);
  assert.doesNotMatch(JSON.stringify(spans), /example|csrf/);
});

test('a write that fails also evicts a snapshot fetched while it was in progress', async () => {
  const write = Promise.withResolvers();
  const { api, cache } = setup(async path => path === events ? Response.json(data(1)) : write.promise);
  await api.request(events);
  const save = api.request('/save', { method: 'PUT', body: {} });
  assert.equal(cache.peek(events), null);
  await api.request(events);
  write.resolve(Response.json({ ok: false }, { status: 409 }));
  await assert.rejects(save, { status: 409 });
  assert.equal(cache.peek(events), null);
});

test('coalesced timeout has one timed-out trace, no cached failure and a working retry', async () => {
  let fail = true;
  const { api, cache, spans } = setup(async (_path, { signal }) => {
    if (!fail) return Response.json(data(1));
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  }, { setTimeout: fn => setTimeout(fn, 5) });
  const result = await Promise.allSettled([api.request(events), api.request(events)]);
  assert.ok(result.every(item => item.reason?.status === 408));
  assert.equal(spans.length, 1);
  assert.equal(spans[0].outcome, 'timeout');
  assert.equal(cache.peek(events), null);
  fail = false;
  assert.deepEqual(structuredClone(await api.request(events)), data(1));
});
