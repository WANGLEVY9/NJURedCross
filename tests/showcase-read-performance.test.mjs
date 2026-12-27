import test from 'node:test';
import assert from 'node:assert/strict';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { showcaseRoutes, consoleShowcaseRoutes } from '../lib/attachment/showcase.js';
import { trackClient } from '../lib/cache/write-tracker.js';
import { clearDisplayReads, invalidateDisplayReads, isDisplayRequest, withDisplayReads } from '../lib/http/display-reads.js';
import { withRequestBudget } from '../lib/http/request-budget.js';
import { json } from '../lib/http/response.js';

const ROOT = '/api/public/showcase';
const POSTS = '宣传展示表', DESIGNS = '宣传投稿表', FILES = '投稿附件表';
const post = i => ({
  _id: 'post-' + i, 条目ID: 'P-' + i, 标题: '报道' + i, 分组: '活动总结', 库ID: 'PRIVATE',
  链接: 'https://article.invalid/' + i, 封面路径: '/PRIVATE/' + i + '.jpg', 排序: String(i),
});
const design = i => ({
  _id: 'design-' + i, 投稿ID: 'D-' + i, 类别: '文创设计', 审核状态: '已通过', 文创类别: '徽章',
  作品标题: '作品' + i, 笔名: '署名' + i, 附件引用: '["A-' + i + '"]', 学号: 'PRIVATE', 正文: 'PRIVATE',
});

function fixture(t, { readTtlMs, beforePage } = {}) {
  t.after(clearDisplayReads);
  const calls = [], links = [], limits = [];
  const tables = {
    [POSTS]: [post(0)],
    [DESIGNS]: [design(0)],
    [FILES]: [{ _id: 'file-0', 附件ID: 'A-0', MIME类型: 'image/jpeg', 上传状态: '已上传', 对象Key: '/design/0.jpg' }],
  };
  const client = trackClient({
    async listRows(table, _view, _order, _convert, start, count) {
      calls.push(table);
      const page = structuredClone(tables[table].slice(start, start + count));
      await beforePage?.(table, page);
      return page;
    },
    async updateRow(table, id, patch) {
      Object.assign(tables[table].find(row => row._id === id), patch);
    },
  }, { onWrite: table => invalidateDisplayReads([table]) });
  const ctx = {
    getBase: async () => client, tables: { showcase: POSTS, submission: DESIGNS, attachment: FILES },
    readTtlMs, json, enforceLimit: (_req, _name, limit) => limits.push(limit),
    config: {
      njuboxToken: 'synthetic', njuboxServerUrl: 'https://box.invalid',
      njuboxFetch: async url => {
        links.push(new URL(url).searchParams.get('path'));
        return Response.json('https://box.invalid/download/' + links.length);
      },
    },
  };
  async function request(tail = '', method = 'GET', encoding = 'identity') {
    const url = new URL(ROOT + tail, 'http://synthetic');
    const req = { method, url: url.pathname, headers: { 'accept-encoding': encoding } };
    const res = { req,
      writeHead(status, headers) { this.status = status; this.headers = headers; },
      end(body) { this.body = Buffer.from(body ?? ''); },
    };
    const serve = () => showcaseRoutes(req, res, url, ctx);
    if (isDisplayRequest(method, url.pathname)) await withDisplayReads(serve);
    else await serve();
    return res;
  }
  const read = async () => JSON.parse((await request()).body);
  return { tables, calls, links, limits, client, ctx, request, read };
}

test('24 showcase requests share both paged reads and return only approved public fields', async t => {
  const gate = Promise.withResolvers();
  const f = fixture(t, { beforePage: table => table === POSTS ? gate.promise : undefined });
  f.tables[DESIGNS] = Array.from({ length: 1000 }, (_, i) => ({ ...design(i), 审核状态: '待审核', 作品标题: 'PRIVATE' }));
  f.tables[DESIGNS].push(design(1000));
  f.tables[POSTS][0].链接 = 'javascript:PRIVATE';
  f.tables[POSTS].push({ ...post(1), 上架: '否', 标题: 'PRIVATE' });
  const reading = Promise.all(Array.from({ length: 24 }, () => f.read()));
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(f.calls, [POSTS, DESIGNS, DESIGNS]);
  } finally { gate.resolve(); }
  const results = await reading;
  for (const result of results) {
    assert.equal(result.total, 2);
    assert.deepEqual(result.groups, result.boards.posts.groups);
    assert.equal(result.groups[0].items[0].link, '');
    assert.equal(result.boards.designs.groups[0].items[0].id, 'D-1000');
    assert.doesNotMatch(JSON.stringify(result), /PRIVATE|待审核|truncated|附件引用/);
  }
  assert.deepEqual(await f.read(), results[0]);
  assert.deepEqual(f.calls, [POSTS, DESIGNS, DESIGNS]);
  assert.deepEqual(f.limits, Array(25).fill(120));
});

test('the list and every ordinary cover share a single post index, never a temporary download URL', async t => {
  const f = fixture(t);
  f.tables[POSTS] = Array.from({ length: 24 }, (_, i) => post(i));
  const covers = await Promise.all(f.tables[POSTS].map(row => f.request('/covers/' + row.条目ID)));
  assert.deepEqual(f.calls, [POSTS]);
  assert.deepEqual(f.limits, Array(24).fill(240));
  assert.deepEqual(f.links.slice().sort(), f.tables[POSTS].map(row => row.封面路径).sort());
  assert.equal((await f.read()).boards.posts.total, 24);
  covers.push(await f.request('/covers/P-0'));
  for (const res of covers) {
    assert.equal(res.status, 302);
    assert.equal(res.headers['cache-control'], 'no-store');
  }
  assert.equal(new Set(covers.map(res => res.headers.location)).size, 25);
  assert.equal((await f.request('/covers/unknown')).status, 404);
  assert.equal(f.links.length, 25);
  assert.deepEqual(f.calls, [POSTS, DESIGNS]);
});

test('console unpublish and republish invalidate the list and ordinary cover together, independent of designs', async t => {
  const f = fixture(t);
  const toggle = visible => consoleShowcaseRoutes({ method: 'PATCH' }, {},
    new URL('http://synthetic/api/console/showcase/items/P-0'), {
      ...f.ctx, session: { username: 'test' }, readJson: async () => ({ visible }),
      json: (_res, status) => status, recordAudit: async () => {},
    });
  assert.equal((await f.read()).total, 2);
  assert.equal(await toggle(false), 200);
  assert.equal((await f.request('/covers/P-0')).status, 404);
  assert.equal(f.links.length, 0);
  assert.equal((await f.read()).boards.posts.total, 0);
  assert.equal(await toggle(true), 200);
  assert.equal((await f.read()).boards.posts.total, 1);
  assert.equal((await f.request('/covers/P-0')).status, 302);
  assert.equal(f.calls.filter(name => name === DESIGNS).length, 1);
  await f.client.updateRow(DESIGNS, 'design-0', { 审核状态: '待审核' });
  assert.equal((await f.read()).boards.designs.total, 0);
  assert.equal(f.calls.at(-1), DESIGNS);
  assert.equal(f.calls.filter(name => name === POSTS).length, 5);
});

test('design cover rechecks approval and complete attachment data even after warming the feed', async t => {
  let truncate;
  const f = fixture(t, { beforePage: (table, page) => { if (table === truncate) page.readMeta = { truncated: true }; } });
  await f.read();
  const cover = () => f.request('/design-cover/D-0');
  assert.equal((await cover()).status, 302);
  f.tables[DESIGNS][0].审核状态 = '待审核';
  assert.equal((await cover()).status, 404);
  f.tables[DESIGNS][0].审核状态 = '已通过';
  f.tables[FILES][0].上传状态 = '已删除';
  assert.equal((await cover()).status, 404);
  for (truncate of [DESIGNS, FILES]) await assert.rejects(cover(), { code: 'incomplete_operational_data' });
  assert.deepEqual(f.links, ['/design/0.jpg']);
});

function enableCoverQueries(f, beforeReturn) {
  const queries = [];
  f.client.query = async sql => {
    queries.push(sql);
    const table = sql.includes('FROM `宣传投稿表`') ? DESIGNS : FILES;
    const key = table === DESIGNS ? '投稿ID' : '附件ID';
    const ids = new Set(Array.from(sql.matchAll(/'([^']+)'/g), m => m[1]));
    const rows = structuredClone(f.tables[table].filter(row => ids.has(row[key])));
    return beforeReturn ? beforeReturn(table, rows) : rows;
  };
  return queries;
}

test('24 approved covers have two narrow reads, 24 fresh links and no cached moderation decision', async t => {
  const f = fixture(t);
  const queries = enableCoverQueries(f);
  f.tables[DESIGNS] = Array.from({ length: 25 }, (_, i) => design(i));
  f.tables[FILES] = f.tables[DESIGNS].map((row, i) => ({
    _id: 'a-' + i, 附件ID: 'A-' + i, 投稿ID: row.投稿ID, MIME类型: 'image/jpeg', 上传状态: '已上传', 对象Key: '/design/' + i,
  })).reverse();
  const request = i => f.request('/design-cover/D-' + i);
  const covers = await Promise.all(Array.from({ length: 24 }, (_, i) => request(i)));
  assert.equal(queries.length, 2);
  assert.equal(f.calls.length, 0);
  assert.match(queries[0], /WHERE `投稿ID` IN/);
  assert.match(queries[1], /WHERE `附件ID` IN/);
  for (const sql of queries) assert.doesNotMatch(sql, /\*|正文|真实姓名|邮箱|上传人|作品标题|D-24|A-24/);
  assert.equal(new Set(covers.map(res => res.headers.location)).size, 24);
  assert.ok(covers.every(res => res.status === 302 && res.headers['cache-control'] === 'no-store'));
  assert.deepEqual(f.links, Array.from({ length: 24 }, (_, i) => '/design/' + i));
  f.tables[DESIGNS][0].审核状态 = '待审核';
  assert.equal((await request(0)).status, 404);
  assert.equal(queries.length, 3);
  f.tables[DESIGNS][0].审核状态 = '已通过';
  f.tables[FILES].at(-1).投稿ID = 'D-24';
  assert.equal((await request(0)).status, 404);
  f.tables[FILES].at(-1).投稿ID = 'D-0';
  f.tables[FILES].at(-1).上传状态 = '已删除';
  assert.equal((await request(0)).status, 404);
  assert.equal(f.links.length, 24);
});

test('design readers respect the original file order and keep each entire reference list in one SQL batch', async t => {
  const f = fixture(t);
  const queries = enableCoverQueries(f);
  f.tables[DESIGNS] = Array.from({ length: 13 }, (_, i) => ({
    ...design(i), 附件引用: JSON.stringify(Array.from({ length: 10 }, (_, j) => 'A-' + i + '-' + (9 - j))),
  }));
  f.tables[FILES] = f.tables[DESIGNS].flatMap((row, i) => [1, 2].map(j => ({
    _id: 'file-' + i + '-' + j, 附件ID: 'A-' + i + '-' + j, MIME类型: 'image/png',
    上传状态: '已上传', 对象Key: '/design/' + i + '-' + j,
  })));
  await Promise.all(f.tables[DESIGNS].map(row => f.request('/design-cover/' + row.投稿ID)));
  assert.equal(queries.length, 3);
  assert.deepEqual(queries.slice(1).map(sql => sql.match(/'A-/g).length), [100, 30]);
  assert.deepEqual(f.links.sort(), Array.from({ length: 13 }, (_, i) => '/design/' + i + '-1').sort());
});

test('overlap, partial pages, wrong identifiers and upstream errors never trigger a scan or issue a URL', async t => {
  for (const source of [DESIGNS, FILES]) {
    for (const breakPage of [rows => [...rows, rows[0]], rows => Object.assign(rows, { readMeta: { truncated: true } }),
      () => [{ _id: 'unexpected', 投稿ID: 'D-1', 附件ID: 'A-1' }], () => { throw Error('PRIVATE'); }]) {
      const f = fixture(t);
      let broken = true;
      enableCoverQueries(f, (table, rows) => table === source && broken ? breakPage(rows) : rows);
      const request = () => f.request('/design-cover/D-0');
      await assert.rejects(request(), error => error.statusCode === 503 && error.code === 'design_cover_read_unavailable'
        && !error.message.includes('PRIVATE'));
      assert.deepEqual(f.calls, []);
      assert.deepEqual(f.links, []);
      broken = false;
      assert.equal((await request()).status, 302);
    }
  }
});

test('a cancelled cover request cannot abort its neighbour or reuse access checks for a later reader', async t => {
  const gate = Promise.withResolvers(), started = Promise.withResolvers();
  const f = fixture(t);
  let first = true;
  const queries = enableCoverQueries(f, async (table, rows) => {
    if (table === DESIGNS && first) { first = false; started.resolve(); await gate.promise; }
    return rows;
  });
  const controller = new AbortController();
  const request = () => f.request('/design-cover/D-0');
  const one = withRequestBudget(request, { signal: controller.signal });
  const two = request();
  try {
    await started.promise;
    controller.abort();
    await assert.rejects(one, { code: 'external_request_cancelled' });
    f.tables[DESIGNS][0].审核状态 = '待审核';
    assert.equal((await request()).status, 404);
  } finally { gate.resolve(); }
  assert.equal((await two).status, 302);
  assert.equal(queries.length, 3);
  assert.equal(f.links.length, 1);
});

test('legacy adapters batch fresh complete reads and reject conflicting bindings without keeping results', async t => {
  const f = fixture(t);
  const request = () => f.request('/design-cover/D-0');
  const results = await Promise.all(Array.from({ length: 24 }, request));
  assert.ok(results.every(response => response.status === 302));
  assert.deepEqual(f.calls, [DESIGNS, FILES]);
  f.tables[FILES][0].投稿ID = 'other';
  assert.equal((await request()).status, 404);
  assert.deepEqual(f.calls, [DESIGNS, FILES, DESIGNS, FILES]);
  f.ctx.readTtlMs = 0;
  await Promise.all([request(), request()]);
  assert.equal(f.calls.length, 8);
});

test('truncated boards may display once but the next request retries just that source', async t => {
  let partial = true;
  const f = fixture(t, { beforePage: (table, page) => {
    if (table === DESIGNS && partial) page.readMeta = { truncated: true };
  } });
  assert.equal((await f.read()).boards.designs.total, 1);
  partial = false;
  f.tables[DESIGNS].push(design(1));
  assert.equal((await f.read()).boards.designs.total, 2);
  assert.equal((await f.read()).boards.designs.total, 2);
  assert.deepEqual(f.calls, [POSTS, DESIGNS, DESIGNS]);
});

test('no stale fallback after five seconds or a shorter configured limit, even during an outage', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  for (const [configured, ttl] of [[90_000, 5000], [250, 250]]) {
    let down = false;
    const f = fixture(t, { readTtlMs: configured, beforePage: table => {
      if (down && table === POSTS) throw new Error('PRIVATE');
    } });
    await f.read();
    t.mock.timers.tick(ttl - 1);
    await f.read();
    assert.deepEqual(f.calls, [POSTS, DESIGNS]);
    f.tables[POSTS][0].上架 = '否';
    t.mock.timers.tick(1);
    down = true;
    await assert.rejects(f.request('/covers/P-0'), { code: 'paged_read_unavailable' });
    down = false;
    assert.equal((await f.request('/covers/P-0')).status, 404);
    assert.equal(f.links.length, 0);
  }
});

test('zero TTL, HEAD, private reads, other clients and missing optional design tables stay isolated', async t => {
  const f = fixture(t, { readTtlMs: 0 });
  await f.read();
  await f.read();
  assert.deepEqual(f.calls, [POSTS, DESIGNS, POSTS, DESIGNS]);
  f.ctx.readTtlMs = 5_000;
  await f.read();
  f.tables[POSTS][0].上架 = '否';
  assert.equal(JSON.parse((await f.request('', 'HEAD')).body).boards.posts.total, 0);
  const other = fixture(t);
  other.tables[POSTS] = [];
  delete other.ctx.tables.submission;
  assert.equal((await other.read()).total, 0);
  assert.deepEqual(other.calls, [POSTS]);
  assert.equal(isDisplayRequest('GET', ROOT + '/design-cover/D-0'), false);
  assert.equal(isDisplayRequest('GET', '/api/console/showcase/items'), false);
  assert.equal(isDisplayRequest('POST', ROOT), false);
});

test('a delayed read cannot repopulate the post index after a moderation write', async t => {
  const gate = Promise.withResolvers();
  let first = true;
  const f = fixture(t, { beforePage: table => {
    if (table === POSTS && first) { first = false; return gate.promise; }
  } });
  const before = f.read();
  try {
    await new Promise(resolve => setImmediate(resolve));
    await f.client.updateRow(POSTS, 'post-0', { 上架: '否' });
    assert.equal((await f.read()).boards.posts.total, 0);
  } finally { gate.resolve(); }
  await before;
  assert.equal((await f.request('/covers/P-0')).status, 404);
  assert.deepEqual(f.calls, [POSTS, DESIGNS, POSTS]);
});

test('one reader timing out cannot cancel a shared read or issue a late Box URL', async t => {
  const gate = Promise.withResolvers();
  const f = fixture(t, { beforePage: table => table === POSTS ? gate.promise : undefined });
  const timed = withRequestBudget(() => f.request('/covers/P-0'), { timeoutMs: 25 });
  const peer = f.read();
  try { await assert.rejects(timed, { code: 'external_request_timeout' }); }
  finally { gate.resolve(); }
  assert.equal((await peer).total, 2);
  assert.deepEqual(f.links, []);
  assert.deepEqual(f.calls, [POSTS, DESIGNS]);
});

test('public boards negotiate lossless representations and release old bytes after either table changes', async t => {
  const f = fixture(t);
  f.tables[POSTS] = Array.from({ length: 25 }, (_, i) => post(i));
  for (const change of [null, POSTS, DESIGNS]) {
    if (change === POSTS) await f.client.updateRow(POSTS, 'post-0', { 上架: '否' });
    if (change === DESIGNS) await f.client.updateRow(DESIGNS, 'design-0', { 审核状态: '已退回' });
    const plain = await f.request();
    assert.equal(JSON.parse(plain.body).total, change === POSTS ? 25 : change === DESIGNS ? 24 : 26);
    for (const [name, decompress] of [['br', brotliDecompressSync], ['gzip', gunzipSync]]) {
      const res = await f.request('/', 'GET', name);
      assert.equal(res.headers['Cache-Control'], 'no-store');
      assert.equal(res.headers.Vary, 'Accept-Encoding');
      assert.equal(res.headers['Content-Encoding'], name);
      assert.equal(res.headers['Content-Length'], res.body.length);
      assert.ok(res.body.length < plain.body.length);
      assert.deepEqual(decompress(res.body), plain.body);
    }
    const disabled = await f.request('', 'GET', 'br;q=0,gzip;q=0');
    assert.equal(disabled.headers['Content-Encoding'], undefined);
    assert.deepEqual(disabled.body, plain.body);
  }
  assert.deepEqual(f.calls, [POSTS, DESIGNS, POSTS, DESIGNS]);
});

test('showcase compression excludes errors, cover links, non-GET requests and management data', () => {
  for (const [method, url, code] of [
    ['GET', ROOT, 503], ['GET', ROOT + '/covers/P-0', 200], ['HEAD', ROOT, 200],
    ['GET', ROOT + '/design-cover/D-0', 200], ['GET', '/api/console/showcase/items', 200], ['POST', ROOT, 200],
  ]) {
    const res = {
      req: { method, url, headers: { 'accept-encoding': 'br, gzip' } },
      writeHead(_status, headers) { this.headers = headers; }, end() {},
    };
    json(res, code, { text: 'synthetic'.repeat(500) });
    assert.equal(res.headers['Content-Encoding'], undefined);
    assert.equal(res.headers['Cache-Control'], 'no-store');
  }
});
