import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, brotliDecompressSync } from 'node:zlib';
import { createServer, get } from 'node:http';
import { once } from 'node:events';
import { createPublicMaterialsPortal } from '../lib/materials/public-portal.js';
import { createProductionMaterialWorkflow } from '../lib/materials/production-workflow.js';
import { MATERIAL_WORKFLOW_TABLE } from '../lib/materials/workflow-store.js';
import { CRANE_TABLE, craneAdminRoutes } from '../lib/community/cranes.js';
import { isDisplayRequest, clearDisplayReads } from '../lib/http/display-reads.js';
import { withRequestBudget } from '../lib/http/request-budget.js';
import { json } from '../lib/http/response.js';
import { publicMaterialsFixture, materialActor, materialBody } from './helpers/public-materials.js';
import { CATALOG, CRANES, STOCK, LEDGER, CONFIG, portalReadFixture, availabilityRow } from './helpers/portal-read-fixture.mjs';

function fixture(t, options = {}) {
  const f = portalReadFixture(options);
  t.after(() => { f.close(); clearDisplayReads(); });
  return f;
}
const times = (f, key) => f.calls.filter(table => table === key).length;
const has = (catalog, id) => catalog.some(item => item.id === id);

test('24 catalogue visitors share a cold read and do not fetch alert configuration or repeat metadata', async t => {
  const f = fixture(t);
  const reads = await Promise.all(Array.from({length: 24}, () => f.read(CATALOG)));
  for (const items of reads) {
    assert.equal(items.length, 2);
    assert.equal(has(items, 'item-1'), false);
    assert.equal(items[0].remaining, 19);
    assert.equal(items[0].approvalMode, 'automatic');
    assert.doesNotMatch(JSON.stringify(items), /PRIVATE|threshold|fingerprint/);
  }
  assert.deepEqual(await f.read(CATALOG), reads[0]);
  assert.deepEqual([...f.calls].sort(), [STOCK, LEDGER, MATERIAL_WORKFLOW_TABLE, 'metadata'].sort());
  const full = await f.materialBundle();
  assert.equal(times(f, CONFIG), 1);
  assert.equal(full.summaries[0].threshold, 12);
  assert.equal(full.summaries[0].quantity, reads[0][0].remaining);
});

test('availability starts before the ledger resolves; unrelated data remains cached after each write', async t => {
  const gate = Promise.withResolvers();
  const f = fixture(t, { wait: table => table === LEDGER ? gate.promise : undefined });
  const reading = f.read(CATALOG);
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(times(f, MATERIAL_WORKFLOW_TABLE), 1);
  } finally { gate.resolve(); }
  const initial = await reading;
  await f.base.updateRow(STOCK, 'item-0', { 现有数量: 9 });
  assert.equal((await f.read(CATALOG))[0].remaining, 8);
  assert.equal(times(f, STOCK), 2);
  assert.equal(times(f, LEDGER), 1);
  await f.base.updateRow(LEDGER, 'flow-0', { 数量: 3 });
  assert.equal((await f.read(CATALOG))[0].remaining, 6);
  assert.equal(times(f, LEDGER), 2);
  assert.equal(times(f, 'metadata'), 1);
  assert.equal(has(initial, 'item-1'), false);
  await f.base.updateRow(MATERIAL_WORKFLOW_TABLE, 'state-item-1', availabilityRow('item-1', 'active'));
  assert.ok(has(await f.read(CATALOG), 'item-1'));
  await f.base.updateRow(MATERIAL_WORKFLOW_TABLE, 'state-item-1', availabilityRow('item-1'));
  assert.equal(has(await f.read(CATALOG), 'item-1'), false);
  assert.equal(times(f, 'metadata'), 3);
  assert.equal(times(f, STOCK), 2);
  assert.equal(times(f, LEDGER), 2);
});

test('an invalid availability record fails closed, then a clean retry succeeds', async t => {
  const f = fixture(t);
  f.tables[MATERIAL_WORKFLOW_TABLE][0].摘要 = 'bad';
  await assert.rejects(f.read(CATALOG), { code: 'materials_record_conflict' });
  f.tables[MATERIAL_WORKFLOW_TABLE] = [availabilityRow('item-1')];
  assert.equal(has(await f.read(CATALOG), 'item-1'), false);
  assert.equal(times(f, 'metadata'), 2);
});

test('a missing registration schema does not cache an empty disabled list across recovery', async t => {
  const f = fixture(t);
  const tables = f.metadata.tables;
  f.metadata.tables = tables.filter(row => row.name !== MATERIAL_WORKFLOW_TABLE);
  const initial = await Promise.all([f.read(CATALOG), f.read(CATALOG)]);
  for (const items of initial) assert.equal(has(items, 'item-1'), true);
  assert.equal(times(f, 'metadata'), 1);
  assert.equal(times(f, MATERIAL_WORKFLOW_TABLE), 0);

  f.metadata.tables = tables;
  assert.equal(has(await f.read(CATALOG), 'item-1'), false);
  assert.equal(times(f, 'metadata'), 2);
  assert.equal(times(f, MATERIAL_WORKFLOW_TABLE), 1);
  assert.equal(times(f, STOCK), 1);
  assert.equal(times(f, LEDGER), 1);
});

test('a missing crane schema is retried immediately and a valid empty feed can be cached', async t => {
  const f = fixture(t, { messages: 0 });
  const tables = f.metadata.tables;
  f.metadata.tables = tables.filter(row => row.name !== CRANE_TABLE);
  assert.deepEqual(await f.read(CRANES), { ok: true, ready: false, items: [] });
  assert.equal(times(f, CRANE_TABLE), 0);
  f.metadata.tables = tables;
  for (let i = 0; i < 2; i++) assert.deepEqual(await f.read(CRANES), { ok: true, ready: true, items: [] });
  assert.equal(times(f, 'metadata'), 2);
  assert.equal(times(f, CRANE_TABLE), 1);
});

test('a verified empty disabled list is reusable without changing direct availability reads', async t => {
  const f = fixture(t);
  f.tables[MATERIAL_WORKFLOW_TABLE] = [];
  for (let i = 0; i < 2; i++) assert.equal(has(await f.read(CATALOG), 'item-1'), true);
  assert.equal(times(f, MATERIAL_WORKFLOW_TABLE), 1);
  f.tables[MATERIAL_WORKFLOW_TABLE].push(availabilityRow('item-1'));
  assert.equal(has(await f.portal.catalog(f.base), 'item-1'), false);
  assert.equal(times(f, MATERIAL_WORKFLOW_TABLE), 2);
});

test('the borrowing filter keeps legacy stock available and rechecks registration state on every call', async () => {
  const items = [{ id: 'kit' }, { id: 'vest' }];
  let checks = 0;
  const workflow = createProductionMaterialWorkflow({ store: {
    async entries(required) {
      assert.equal(required, false);
      checks++;
      if (checks === 1) return { ready: false, records: [] };
      const availability = checks === 2 ? 'disabled' : 'active';
      return { ready: true, records: [{ document: { kind: 'asset', inventoryId: 'kit', availability } }] };
    },
  } });
  assert.deepEqual(await workflow.filterAvailable(items), items);
  assert.deepEqual(await workflow.filterAvailable(items), [items[1]]);
  assert.deepEqual(await workflow.filterAvailable(items), items);
  assert.equal(checks, 3);
});

test('a display result can never authorize a loan when stock changed or the item was disabled', async t => {
  const f = publicMaterialsFixture();
  t.after(() => f.store.close());
  let authoritative = 0, visible = 0;
  const portal = createPublicMaterialsPortal({
    getProfileBase: async () => f.profileBase, store: f.store, today: () => '2026-10-21',
    getCatalogInventory: async () => { visible++; return { summaries: f.summaries }; },
    getInventory: async () => ({ summaries: ++authoritative === 1 ? [{ ...f.summaries[0], quantity: 0 }] : [] }),
  });
  assert.equal((await portal.catalog(f.client))[0].remaining, 8);
  for (const code of ['material_stock_insufficient', 'material_not_found']) {
    await assert.rejects(portal.request(f.client, materialActor, materialBody), { code });
  }
  assert.equal(visible, 1);
  assert.equal(authoritative, 2);
  assert.deepEqual(f.writes, []);
});

test('a zero row TTL bypasses the feed, disabled-ID and stock caches', async t => {
  const f = fixture(t, { ttlMs: 0 });
  for (let i = 0; i < 2; i++) { await f.read(CATALOG); await f.read(CRANES); }
  for (const key of [STOCK, LEDGER, MATERIAL_WORKFLOW_TABLE, CRANE_TABLE]) assert.equal(times(f, key), 2);
  assert.equal(times(f, 'metadata'), 4);
});

test('the homepage shares only approved messages, including later pages and the update-time fallback', async t => {
  const f = fixture(t, { messages: 1254 });
  f.tables[CRANE_TABLE][0].更新时间 = '99999999';
  const result = await Promise.all(Array.from({length: 24}, () => f.read(CRANES)));
  assert.equal(times(f, 'metadata'), 1);
  assert.equal(times(f, CRANE_TABLE), 2);
  const feed = result[0];
  assert.equal(feed.ready, true);
  assert.equal(feed.items.length, 12);
  assert.deepEqual(feed.items.slice(0, 2).map(item => item.id), ['crane-0', 'crane-1253']);
  assert.deepEqual(Object.keys(feed.items[0]).sort(), ['author', 'content', 'id']);
  assert.doesNotMatch(JSON.stringify(feed), /PRIVATE|待审核|已下架/);
  assert.deepEqual(await f.read(CRANES), feed);
  assert.equal(times(f, CRANE_TABLE), 2);
});

test('moderation invalidates the homepage projection without re-reading inventory', async t => {
  const f = fixture(t);
  await f.read(CATALOG);
  const feed = await f.read(CRANES);
  const id = feed.items[0].id;
  const review = status => craneAdminRoutes({method:'PATCH'}, {}, new URL('http://synthetic/api/community/cranes/' + id), {
    base: f.base, session: { username: 'synthetic-admin' }, json: (_res, code) => code,
    readJson: async () => ({ status }), audit: async () => {},
  });
  assert.equal(await review('已下架'), 200);
  assert.equal(has((await f.read(CRANES)).items, id), false);
  assert.equal(await review('已发布'), 200);
  assert.equal(has((await f.read(CRANES)).items, id), true);
  await f.read(CATALOG);
  assert.equal(times(f, STOCK), 1);
  assert.equal(times(f, MATERIAL_WORKFLOW_TABLE), 1);
});

test('an older in-flight read cannot repopulate a moderated feed or a newly disabled item', async t => {
  for (const [route, table, id] of [[CRANES, CRANE_TABLE, 'crane-0'], [CATALOG, MATERIAL_WORKFLOW_TABLE, 'item-1']]) {
    const started = Promise.withResolvers(), finish = Promise.withResolvers();
    let paused = false;
    const f = fixture(t, { wait: async name => {
      if (name !== table || paused) return;
      paused = true;
      started.resolve();
      await finish.promise;
    }});
    if (route === CATALOG) f.tables[table] = [availabilityRow(id, 'active')];
    const before = f.read(route);
    await started.promise;
    try {
      if (route === CATALOG) await f.base.updateRow(table, 'state-' + id, availabilityRow(id));
      else await f.base.updateRow(table, id, { 状态: '已下架' });
      const after = await f.read(route);
      assert.equal(has(after.items ?? after, id), false);
    } finally { finish.resolve(); }
    await before;
    const latest = await f.read(route);
    assert.equal(has(latest.items ?? latest, id), false);
    assert.equal(times(f, table), 2);
  }
});

test('a truncated message page or upstream outage is never cached as a valid feed', async t => {
  let attempt = 0;
  const f = fixture(t, { wait: async (name, page) => {
    if (name === CRANE_TABLE && ++attempt === 1) page.readMeta = { truncated: true };
    if (name === CRANE_TABLE && attempt === 2) throw new Error('PRIVATE');
  }});
  await assert.rejects(f.read(CRANES), { code: 'incomplete_operational_data' });
  await assert.rejects(f.read(CRANES), { code: 'paged_read_unavailable' });
  assert.ok((await f.read(CRANES)).items.length > 0);
  assert.equal(attempt, 3);
});

for (const route of [CATALOG, CRANES]) {
  test(route + ' keeps a shared read alive for the second visitor when the first times out', async t => {
    const gate = Promise.withResolvers();
    const f = fixture(t, { wait: name => name === 'metadata' ? gate.promise : undefined });
    const timed = withRequestBudget(() => f.read(route), { timeoutMs: 25 });
    const peer = f.read(route);
    try {
      await assert.rejects(timed, { code: 'external_request_timeout' });
    } finally { gate.resolve(); }
    const done = await peer;
    assert.ok((done.items ?? done).length > 0);
    assert.equal(times(f, 'metadata'), 1);
  });
  test(route + ' negotiates gzip and Brotli losslessly while preserving no-store', async t => {
    const f = fixture(t, { inventory: 100, messages: 42 });
    for (const row of f.tables[CRANE_TABLE]) row.内容 = '合成寄语'.repeat(35);
    const original = await f.request(route);
    for (const [encoding, unpack] of [['br', brotliDecompressSync], ['gzip', gunzipSync]]) {
      const res = await f.request(route, encoding);
      assert.equal(res.headers['Content-Encoding'], encoding);
      assert.equal(res.headers.Vary, 'Accept-Encoding');
      assert.equal(res.headers['Cache-Control'], 'no-store');
      assert.equal(res.headers['Content-Length'], res.bytes.length);
      assert.ok(res.bytes.length < original.bytes.length);
      assert.deepEqual(unpack(res.bytes), original.bytes);
    }
    const plain = await f.request(route, 'gzip;q=0, br;q=0');
    assert.equal(plain.headers['Content-Encoding'], undefined);
    assert.deepEqual(plain.bytes, original.bytes);
  });
}

test('POST, loans, returns, eligibility, moderation and error bodies stay out of the new compression rules', () => {
  for (const [method, url, code] of [
    ['POST', CRANES, 200], ['POST', CATALOG, 200], ['GET', CATALOG, 503], ['GET', CRANES, 400],
    ['GET','/api/public/materials/loans',200], ['GET','/api/public/materials/returns',200],
    ['GET','/api/public/materials/borrow-eligibility',200], ['GET','/api/community/cranes',200],
  ]) {
    const res = { req: { method, url, headers: { 'accept-encoding':'gzip, br' } },
      writeHead(_status, headers) { this.headers = headers; }, end() {} };
    json(res, code, { text:'synthetic'.repeat(500) });
    assert.equal(res.headers['Content-Encoding'], undefined);
    assert.equal(res.headers['Cache-Control'], 'no-store');
    if (code === 200) assert.equal(isDisplayRequest(method, url), false);
  }
});

test('out-of-band changes expire at the feed and availability caps even with a long row TTL', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const f = fixture(t, { ttlMs: 120_000 });
  const feed = await f.read(CRANES);
  const first = feed.items[0].id;
  assert.ok(has(await f.read(CATALOG), 'item-0'));
  // Simulate an edit made directly in the upstream table, outside the application's write tracker.
  f.tables[CRANE_TABLE].find(row => row._id === first).状态 = '已下架';
  f.tables[MATERIAL_WORKFLOW_TABLE].push(availabilityRow('item-0'));
  t.mock.timers.tick(4_999);
  assert.equal((await f.read(CRANES)).items[0].id, first);
  t.mock.timers.tick(1);
  assert.equal(has((await f.read(CRANES)).items, first), false);
  assert.equal(times(f, CRANE_TABLE), 2);
  t.mock.timers.tick(25_000);
  assert.equal(has(await f.read(CATALOG), 'item-0'), false);
  assert.equal(times(f, MATERIAL_WORKFLOW_TABLE), 2);
  assert.equal(times(f, STOCK), 1);
});

test('expired publication or eligibility data is not reused when the backing store fails', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let unavailable = false;
  const f = fixture(t, { wait: name => {
    if (unavailable && name === 'metadata') throw Error('synthetic upstream unavailable');
  } });
  await Promise.all([f.read(CRANES), f.read(CATALOG)]);
  t.mock.timers.tick(30_001);
  unavailable = true;
  await assert.rejects(f.read(CRANES));
  await assert.rejects(f.read(CATALOG));
  unavailable = false;
  f.tables[CRANE_TABLE] = [];
  f.tables[MATERIAL_WORKFLOW_TABLE].push(availabilityRow('item-0'));
  assert.deepEqual((await f.read(CRANES)).items, []);
  assert.equal(has(await f.read(CATALOG), 'item-0'), false);
});

test('two independent data sources never share the same catalog or approved messages', async t => {
  const left = fixture(t);
  const right = fixture(t);
  right.tables[STOCK][0].现有数量 = 8;
  right.tables[CRANE_TABLE] = [];
  const [l, r, lf, rf] = await Promise.all([left.read(CATALOG), right.read(CATALOG), left.read(CRANES), right.read(CRANES)]);
  assert.equal(l[0].remaining, 19);
  assert.equal(r[0].remaining, 7);
  assert.ok(lf.items.length > 0);
  assert.deepEqual(rf.items, []);
});

test('loopback HTTP serves identical encoded bytes with accurate framing and no private fields', async t => {
  const f = fixture(t, { inventory: 120, messages: 45 });
  for (const row of f.tables[CRANE_TABLE]) row.内容 = '合成寄语'.repeat(20);
  const server = createServer((req, res) => {
    f.serve(req, res).catch(() => { res.writeHead(500); res.end(); });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  async function download(route, encoding) {
    const options = {
      host: '127.0.0.1', port: server.address().port, path: route + '?sample=1',
      headers: { 'Accept-Encoding': encoding }, agent: false,
    };
    const [response] = await once(get(options), 'response');
    const chunks = [];
    for await (const chunk of response) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    assert.equal(response.statusCode, 200);
    assert.equal(Number(response.headers['content-length']), raw.length);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.match(response.headers.vary, /accept-encoding/i);
    assert.equal(response.headers['content-encoding'], encoding === 'identity' ? undefined : encoding);
    return encoding === 'br' ? brotliDecompressSync(raw) : encoding === 'gzip' ? gunzipSync(raw) : raw;
  }
  for (const route of [CATALOG, CRANES]) {
    const [plain, gzip, br] = await Promise.all(['identity', 'gzip', 'br'].map(enc => download(route, enc)));
    assert.deepEqual(gzip, plain);
    assert.deepEqual(br, plain);
    assert.ok(!plain.includes('PRIVATE'));
    assert.ok(JSON.parse(plain));
  }
  assert.equal(times(f, STOCK), 1);
  assert.equal(times(f, CRANE_TABLE), 1);
});
