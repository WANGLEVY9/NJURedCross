import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { downloadBudget } from '../packages/shared/src/abort-signals.js';
import { isVerificationInputError } from '../packages/shared/src/password-policy.js';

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
    '@njuredcross/shared/password-policy': { isVerificationInputError },
    '@njuredcross/shared/abort-signals': { combineSignals: signals => AbortSignal.any(signals), downloadBudget },
    './telemetry': { reportTiming: span => spans.push(span) },
  });
  return { api, spans, cache: cache.publicReads };
}

const member = '/api/portal/me?view=warmth';
const morning = '/api/morning/card';
const inbox = '/api/public/warmth/blessings/delivered';
const sent = '/api/public/warmth/blessings/mine';
const first = { user: { username: 'first' }, csrfToken: 'one' };
const second = { user: { username: 'second' }, csrfToken: 'two' };

// Keep both the community loader and the HTTP retry / 401 path in this test.
function warmthRead(slowPath) {
  const pending = Promise.withResolvers(), started = Promise.withResolvers();
  const calls = [];
  const { api } = setup(async path => {
    calls.push(path);
    if (path === slowPath && calls.filter(url => url === path).length === 1) {
      started.resolve();
      return pending.promise;
    }
    return Response.json(path === member
      ? { ok: true, enrollments: [{ program: 'birthday', status: '已确认' }] }
      : { ok: true, blessings: [] });
  });
  const { loadWarmthState } = moduleUnderTest('../app/(portal)/community/_community/community-data', {}, {
    '@/lib/api': api, '@/lib/public-reads': {}, './community-copy': { WARMTH_SUBMISSION_LIMIT: 3 },
  });
  api.setSession(first);
  return { api, calls, pending, started: started.promise, result: loadWarmthState() };
}

test('late private 401 responses cannot sign out a newly signed-in member', async () => {
  for (const path of [inbox, sent, member, morning]) {
    const { api, pending, started, result } = warmthRead(path);
    await started;
    api.setSession(second);
    pending.resolve(Response.json({ ok: false }, { status: 401 }));
    await assert.rejects(result, { status: 401 });
    assert.equal(api.getSessionState().user?.username, 'second', path);
  }
});

test('a transient failure cannot replay an obsolete warmth read as the new member', async () => {
  for (const path of [inbox, sent, member, morning]) {
    const { api, calls, pending, started, result } = warmthRead(path);
    await started;
    api.setSession(second);
    pending.resolve(Response.json({ ok: false }, { status: 502 }));
    await assert.rejects(result, { status: 401 });
    assert.equal(calls.filter(url => url === path).length, 1, path);
    assert.equal(api.getSessionState().user?.username, 'second');
  }
});

test('signing back in or replacing a session invalidates even a successful old letter read', async () => {
  for (const change of [api => { api.setSession(second); api.setSession(first); },
    api => api.setSession({ ...first, csrfToken: 'replacement' })]) {
    const { api, pending, started, result } = warmthRead(inbox);
    await started;
    change(api);
    pending.resolve(Response.json({ ok: true, blessings: [{ id: 'old' }] }));
    await assert.rejects(result, { status: 401 });
    assert.equal(api.getSessionState().user?.username, 'first');
  }
});

test('same-session metadata refresh preserves retries and a current 401 still signs out', async () => {
  const read = warmthRead(inbox);
  await read.started;
  read.api.setSession({ ...first, expiresAt: '2028-01-01' });
  read.pending.resolve(Response.json({ ok: false }, { status: 502 }));
  assert.equal((await read.result).lettersError, false);
  assert.equal(read.calls.filter(path => path === inbox).length, 2);
  const expired = warmthRead(inbox);
  await expired.started;
  expired.pending.resolve(Response.json({ ok: false }, { status: 401 }));
  await assert.rejects(expired.result, { status: 401 });
  assert.equal(expired.api.getSessionState().authenticated, false);
});

test('verification errors stay local to the form and a later session failure still signs out', async () => {
  let code = 'invalid_code';
  const { api, spans } = setup(async () => Response.json({ ok: false, code }, { status: 401 }));
  api.setSession(first);
  const submit = path => api.request('/api/auth/' + path, { method: 'POST', body: {} });
  await assert.rejects(submit('change-password'), error => error.status === 401 && !error.isAuth);
  assert.equal(api.getSessionState().user?.username, 'first');
  code = 'registration_password_mismatch';
  await assert.rejects(submit('verify-email'), error => error.status === 401 && !error.isAuth);
  assert.equal(api.getSessionState().user?.username, 'first');
  code = 'login_required';
  await assert.rejects(submit('change-password'), error => error.isAuth);
  assert.equal(api.getSessionState().authenticated, false);
  assert.deepEqual(spans.map(span => span.status), [401, 401, 401]);
});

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

test('binary deadlines cover headers and stalled bodies, cancellation is distinct, and retry works', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const path = '/api/console/synthetic-export';
  let calls = 0;
  let cancelled = false;
  const { api, spans } = setup(async (_path, { signal }) => {
    calls++;
    if (calls === 2) return new Response(new ReadableStream({
      start(controller) { controller.enqueue(Uint8Array.of(1)); },
      cancel() { cancelled = true; },
    }));
    if (calls === 4) return new Response('file', { headers: { 'Content-Disposition': 'attachment', 'Content-Type': 'text/csv' } });
    if (calls === 5) return Response.json({ ok: false, code: 'denied' }, { status: 403 });
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  });
  const timeout = { code: 'download_timeout', status: 408 };
  const headers = assert.rejects(api.requestBlob(path, { method: 'POST', body: {} }), timeout);
  t.mock.timers.tick(60_000);
  await headers;
  const body = assert.rejects(api.requestBlob(path), timeout);
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(30_000);
  await body;
  assert.equal(cancelled, true);
  const controller = new AbortController();
  const aborted = assert.rejects(api.requestBlob(path, { signal: controller.signal }), { name: 'AbortError' });
  controller.abort();
  await aborted;
  const { blob, disposition } = await api.requestBlob(path);
  assert.equal(await blob.text(), 'file');
  assert.equal(blob.type, 'text/csv');
  assert.equal(disposition, 'attachment');
  await assert.rejects(api.requestBlob(path), { status: 403 });
  assert.equal(calls, 5);
  assert.deepEqual(spans.map(({ phase, outcome, status }) => [phase, outcome, status]), [
    ['binary', 'timeout', 0], ['binary', 'timeout', 200], ['binary', 'aborted', 0],
    ['binary', 'success', 200], ['binary', 'http', 403],
  ]);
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
