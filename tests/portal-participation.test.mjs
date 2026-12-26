import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { readPublicProjects } from '../lib/events/public-projects.js';
import { eventFigures, PUBLIC_INVENTORY_TABLE, readParticipationStats } from '../lib/events/public-overview.js';
import { withDisplayReads, invalidateDisplayReads } from '../lib/http/display-reads.js';
import { withRequestBudget } from '../lib/http/request-budget.js';

const projects = [
  { 活动ID: 'alpha', 活动名称: '活动一', 状态: '报名中', 容量: 5 },
  { 活动ID: 'beta', 活动名称: '活动二', 状态: '进行中', 容量: 8 },
  { 活动ID: 'private', 活动名称: '内部活动', 状态: '报名中', 公开范围: '仅管理员' },
];
const events = [
  { status: '报名中', remaining: 3, confirmed: 4, waitlisted: 2 },
  { status: '报名中', type: '献血车专项', blood: { start: '2027-02-03' }, remaining: 3, confirmed: 2, waitlisted: 0 },
  { status: '报名中', blood: {}, remaining: 5, confirmed: 1, waitlisted: 3 },
  { status: '已结束', remaining: 2, confirmed: 7, waitlisted: 0 },
];
const loadEvents = async () => events;
const expected = { openPrograms: 2, openSeats: 3, totalRegistrations: 19 };

test('no publicly listed legacy project means no session or registration reads', async () => {
  for (const source of [[], [projects[2]], [{ 状态: '草稿' }]]) {
    const result = await readPublicProjects(async () => source, assert.fail, assert.fail);
    assert.deepEqual(result, []);
  }
});

test('legacy catalogue indexes each row once, isolates same session IDs and keeps sort/seat rules', async () => {
  const sessions = [
    { 活动ID: 'alpha', 场次ID: 'same', 容量: 1, 开始时间: '2027-01-03' },
    { 活动ID: 'alpha', _id: 'first', 开始时间: '2027-01-01' },
    { 活动ID: 'beta', 场次ID: 'same', 容量: 4 },
  ];
  const registrations = ['已确认', '候补', '已取消', '已签到', '待筛选'].map(报名状态 =>
    ({ 活动ID: 'alpha', 场次ID: 'same', 报名状态, 邮箱: 'private@example.invalid' }));
  registrations.push({ 活动ID: 'private', 场次ID: 'same', 报名状态: '已确认' });
  const before = structuredClone({ projects, sessions, registrations });
  let started = false;
  const output = await readPublicProjects(async () => projects, async () => {
    started = true;
    await Promise.resolve();
    return sessions;
  }, async () => {
    assert.equal(started, true);
    return registrations;
  });
  assert.equal(output.length, 2);
  assert.deepEqual(output.map(row => [row.confirmed, row.waitlisted, row.remaining]), [[1, 1, 4], [0, 0, 8]]);
  assert.deepEqual(output[0].sessions.map(item => [item.sessionId, item.remaining, item.full]), [
    ['first', 5, false], ['same', 0, true],
  ]);
  assert.equal(output[1].sessions[0].confirmed, 0);
  assert.doesNotMatch(JSON.stringify(output), /private|内部活动|邮箱/);
  assert.deepEqual({ projects, sessions, registrations }, before);
});

test('a truncated table fails closed even if the first page contained no public projects', async () => {
  for (let index = 0; index < 3; index++) {
    const loaders = [projects, [], []].map((rows, i) => async () =>
      i === index ? Object.assign([], { readMeta: { truncated: true } }) : rows);
    await assert.rejects(readPublicProjects(...loaders), { code: 'incomplete_operational_data' });
  }
});

test('stats return only aggregate figures, coalesce cold reads and invalidate only on relevant writes', async () => {
  let queries = 0;
  const client = {
    async query(sql) {
      assert.equal(sql, 'SELECT COUNT(*) AS `count` FROM `工位物资表`');
      queries++;
      return [{ count: String(71 + queries), private: 'omit this' }];
    },
    listRows: assert.fail,
  };
  const read = () => withDisplayReads(() => readParticipationStats(client, loadEvents));
  const results = await Promise.all(Array.from({ length: 24 }, read));
  assert.equal(queries, 1);
  for (const result of results) {
    assert.deepEqual(result, { ok: true, partial: false, stats: { ...expected, inventoryCategories: 72 } });
  }
  invalidateDisplayReads(['无关表']);
  await read();
  assert.equal(queries, 1);
  invalidateDisplayReads([PUBLIC_INVENTORY_TABLE]);
  assert.equal((await read()).stats.inventoryCategories, 73);
  assert.equal(queries, 2);
  await readParticipationStats(client, loadEvents);
  assert.equal(queries, 3, 'outside the display scope there is no process cache');
});

test('a rejected or malformed count is never stored or reported as zero', async () => {
  for (const bad of [null, [], [{ count: '1.5' }], [{ count: '' }], [{ count: null }], [{ count: -1 }],
    [{ count: 5 }, { count: 6 }], Object.assign([{ count: 5 }], { readMeta: { truncated: true } })]) {
    let attempt = 0;
    const client = { query: async () => ++attempt === 1 ? bad : [{ count: 0 }] };
    const read = () => withDisplayReads(() => readParticipationStats(client, loadEvents));
    assert.deepEqual(await read(), { ok: true, partial: true, stats: expected });
    assert.deepEqual(await read(), { ok: true, partial: false, stats: { ...expected, inventoryCategories: 0 } });
  }
});

test('one unavailable source preserves the other and two failures return a redacted service error', async () => {
  const fail = async () => { throw new Error('private error text'); };
  assert.deepEqual(await readParticipationStats({ query: fail }, loadEvents), { ok: true, partial: true, stats: expected });
  assert.deepEqual(await readParticipationStats({ query: async () => [{ count: 14 }] }, fail),
    { ok: true, partial: true, stats: { inventoryCategories: 14 } });
  await assert.rejects(readParticipationStats({ query: fail }, fail),
    e => e.statusCode === 503 && e.code === 'overview_unavailable' && !e.message.includes('private'));
  assert.throws(() => eventFigures(Object.assign([], { readMeta: { truncated: true } })), { statusCode: 503 });
});

test('a cancelled request cannot turn an interrupted upstream read into successful partial statistics', async () => {
  const stop = new AbortController();
  const client = { query: async () => { stop.abort(); return [{ count: 2 }]; } };
  await assert.rejects(withRequestBudget(() => readParticipationStats(client, loadEvents), { signal: stop.signal }));
});

test('a late pre-write count cannot overwrite a post-write read, and zero TTL disables reuse', async () => {
  const stale = Promise.withResolvers();
  const began = Promise.withResolvers();
  let calls = 0;
  const client = { async query() {
    if (++calls === 1) { began.resolve(); return stale.promise; }
    return [{ count: calls }];
  } };
  const read = ttl => withDisplayReads(() => readParticipationStats(client, loadEvents, ttl));
  const first = read();
  await began.promise;
  invalidateDisplayReads([PUBLIC_INVENTORY_TABLE]);
  assert.equal((await read()).stats.inventoryCategories, 2);
  stale.resolve([{ count: 1 }]);
  await first;
  assert.equal((await read()).stats.inventoryCategories, 2);
  assert.equal((await read(0)).stats.inventoryCategories, 3);
  assert.equal((await read(0)).stats.inventoryCategories, 4);
});

test('only view=stats uses the aggregate, old clients still receive the full public overview', async () => {
  const source = await readFile(new URL('../server.js',import.meta.url), 'utf8');
  const route = source.slice(source.indexOf('async function publicRoutes('), source.indexOf("if (req.method === 'GET' && url.pathname === '/api/public/events')"));
  const ttl = source.slice(source.indexOf('function rowsReadMs()'), source.indexOf('async function loadAllRows('));
  let full = 0, queries = 0;
  const client = { query: async () => [{ count:++queries }] };
  const context = {
    process: { env: { PLATFORM_ROWS_READ_MS: '0' } }, birthdayRollout: { enabled: false },
    getBase: async () => client, getPublicEvents: loadEvents, readParticipationStats,
    getPublicOverview: async () => ({ ok:true, full:++full }),
    json: (_res,status,body) => { assert.equal(status,200); return body; },
  };
  vm.createContext(context);
  vm.runInContext(ttl + route + '}\nglobalThis.run=publicRoutes', context);
  const call = search => withDisplayReads(() => context.run({ method:'GET' }, {}, new URL('https://local.invalid/api/public/overview'+search)));
  assert.equal((await call('')).full, 1);
  assert.equal((await call('?view=other')).full, 2);
  assert.equal(queries, 0);
  assert.equal((await call('?view=stats')).stats.inventoryCategories, 1);
  assert.equal((await call('?view=stats')).stats.inventoryCategories, 2);
  assert.equal(full, 2);
});
