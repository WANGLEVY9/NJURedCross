import test from 'node:test';
import assert from 'node:assert/strict';
import { readInventoryCount, readParticipationStats, countPublicOpenSeats } from '../lib/events/public-overview.js';
import { readProjectRegistrationRows } from '../lib/events/public-registration-rows.js';
import { readPublicProjects } from '../lib/events/public-projects.js';
import { assertCompleteRows } from '../lib/events/safety.js';
import { withDisplayReads, invalidateDisplayReads } from '../lib/http/display-reads.js';
import { withRequestBudget } from '../lib/http/request-budget.js';
import { serverFunctions } from './helpers/server-functions.mjs';
import { json } from '../lib/http/response.js';
import { createReadCache } from '../lib/http/read-cache.js';
import { portalLoopback } from './helpers/portal-loopback.mjs';

const projects = '活动项目表', sessions = '活动场次表', registrations = '活动报名表', inventory = '工位物资表';
const data = value => JSON.parse(JSON.stringify(value));
const rows = ['已确认', '候补', '已取消', '已签到', '待筛选'].map((报名状态, i) => ({
  _id: 'r' + i, 活动ID: 'A', 报名状态, 场次ID: 's', 南大邮箱: 'PRIVATE', 报名答案: 'PRIVATE',
}));
function fixture({ env = {}, listed = true, count = 14 } = {}) {
  const sql = [], scans = [];
  const tables = {
    [inventory]: Array.from({ length: count }, () => ({ 内部: 'PRIVATE' })),
    [projects]: [{ 活动ID: 'A', 状态: listed ? '报名中' : '草稿', 容量: 4 },
      { 活动ID: 'B', 状态: '已结束', 公开范围: listed ? '' : '仅管理员' }],
    [sessions]: ['A', 'B'].map(活动ID => ({ 活动ID, 场次ID: 's', 容量: 2 })),
    [registrations]: rows,
  };
  const client = {
    async query(query) {
      sql.push(query);
      if (query.startsWith('SELECT COUNT(*)')) return [{ count: String(tables[inventory].length) }];
      assert.equal(query, "SELECT `_id`, `活动ID`, `报名状态`, `场次ID` FROM `活动报名表` WHERE `报名状态` IN ('已确认','候补') LIMIT 1000 OFFSET 0");
      return tables[registrations].filter(row => ['已确认', '候补'].includes(row.报名状态));
    },
  };
  const bindings = {
    assertCompleteRows, countPublicOpenSeats, readInventoryCount, readProjectRegistrationRows, readPublicProjects,
    inventoryTable: inventory, eventProjectTable: projects, eventSessionTable: sessions, eventRegistrationTable: registrations,
    publicPrograms: [{ id: 'events' }], publicEmailDomains: ['example.invalid'], process: { env },
    listAllRows: async (_client, table) => { scans.push(table); return tables[table]; },
    projectWorkflowEvents: () => [],
  };
  const functions = serverFunctions(['loadPublicOverview', 'loadPublicEvents', 'rowsReadMs'], bindings);
  bindings.getPublicEvents = functions.loadPublicEvents;
  return { sql, scans, tables, client, bindings, load: () => withDisplayReads(() => functions.loadPublicOverview(client)) };
}

test('the two live HTTP overview routes share reads, serve compressed public fields and isolate failed totals', async t => {
  const f = fixture();
  const route = serverFunctions(['publicRoutes', 'getPublicEvents', 'loadPublicEvents', 'getPublicOverview', 'loadPublicOverview', 'rowsReadMs'], {
    ...f.bindings, getBase: async () => f.client, json, readParticipationStats, publicReadCache: createReadCache(),
    birthdayRollout: { enabled: false },
  });
  const get = await portalLoopback(t, route.publicRoutes);
  const full = '/api/public/overview', stats = full + '?view=stats';
  f.tables[projects][0].活动简介 = '合成介绍'.repeat(400);
  const [a, b] = await Promise.all([get(full, { 'accept-encoding': 'gzip' }), get(stats)]);
  assert.equal(a.status, 200);
  assert.equal(a.headers.get('content-encoding'), 'gzip');
  assert.equal(a.headers.get('cache-control'), 'no-store');
  const [body, totals] = await Promise.all([a.json(), b.json()]);
  assert.equal(body.stats.totalRegistrations, totals.stats.totalRegistrations);
  assert.equal(totals.stats.inventoryCategories, 14);
  assert.equal(f.sql.length, 2);
  assert.doesNotMatch(JSON.stringify([body, totals]), /PRIVATE|报名答案|南大邮箱/);
  invalidateDisplayReads([inventory]);
  const query = f.client.query;
  f.client.query = async () => { throw Error('PRIVATE'); };
  const degraded = await (await get(stats)).json();
  assert.equal(degraded.partial, true);
  assert.equal(degraded.stats.inventoryCategories, undefined);
  assert.equal(degraded.stats.totalRegistrations, 2);
  f.client.query = query;
  f.tables[inventory].push({});
  assert.equal((await (await get(stats)).json()).stats.inventoryCategories, 15);
});

test('the full homepage preserves cards, totals and session counts while sharing narrow reads with the stats view', async () => {
  const f = fixture();
  const [full, stats] = await Promise.all([
    f.load(), withDisplayReads(() => readParticipationStats(f.client, async () => [])),
  ]);
  assert.equal(stats.stats.inventoryCategories, 14);
  assert.deepEqual(f.scans, [projects, sessions]);
  assert.equal(f.sql.length, 2);
  assert.equal(f.sql[0], 'SELECT COUNT(*) AS `count` FROM `工位物资表`');
  assert.deepEqual(data(full.stats), { openEvents: 1, openSeats: 3, totalRegistrations: 2, inventoryCategories: 14, volunteerRecords: null });
  assert.equal(full.featured[0].sessions[0].confirmed, 1);
  assert.equal(full.recent[0].sessions[0].confirmed, 0);
  assert.doesNotMatch(JSON.stringify(full), /PRIVATE|报名答案|南大邮箱/);
  for (const legacy of [false, true]) {
    const other = fixture({ env: legacy ? { PLATFORM_PUBLIC_REGISTRATION_READ: 'rows', PLATFORM_PORTAL_READ_MODE: 'rows' } : {} });
    if (!legacy) delete other.client.query;
    const equivalent = await other.load();
    assert.deepEqual(data({ ...full, updatedAt: '' }), data({ ...equivalent, updatedAt: '' }));
    assert.equal(other.sql.length, 0);
    assert.deepEqual(other.scans.sort(), [projects, inventory, sessions, registrations].sort());
  }
});

test('writes invalidate the matching table only, missing projects skip both extra reads and zero TTL always reloads', async () => {
  const f = fixture();
  await Promise.all(Array.from({ length: 24 }, f.load));
  assert.equal(f.sql.length, 2);
  f.tables[inventory].push({});
  invalidateDisplayReads([inventory]);
  assert.equal((await f.load()).stats.inventoryCategories, 15);
  assert.equal(f.sql.length, 3);
  f.tables[registrations] = [];
  invalidateDisplayReads([registrations]);
  assert.equal((await f.load()).stats.totalRegistrations, 0);
  assert.equal(f.sql.length, 4);
  const empty = fixture({ listed: false });
  assert.equal((await empty.load()).stats.openEvents, 0);
  assert.deepEqual(empty.scans, [projects]);
  assert.equal(empty.sql.length, 1);
  const fresh = fixture({ env: { PLATFORM_ROWS_READ_MS: '0' } });
  await fresh.load();
  await fresh.load();
  assert.equal(fresh.sql.length, 4);
});

test('invalid, truncated and failed aggregate reads never report zero or retry with a full inventory scan', async () => {
  for (const bad of [[], null, [{ count: '-1' }], [{ count: 1.2 }], [{ count: 2 }, { count: 3 }],
    Object.assign([{ count: 5 }], { readMeta: { truncated: true } }), new Error('PRIVATE')]) {
    const f = fixture({ listed: false });
    const query = f.client.query;
    f.client.query = async () => { if (bad instanceof Error) throw bad; return bad; };
    await assert.rejects(f.load(), error => error.statusCode === 503 && !error.message.includes('PRIVATE'));
    assert.deepEqual(f.scans, [projects]);
    f.client.query = query;
    assert.equal((await f.load()).stats.inventoryCategories, 14);
  }
});

test('project signup SQL rejects overlap, out-of-scope statuses and overflow, and preserves cancellation', async () => {
  const page = Array.from({ length: 1000 }, (_, i) => ({ ...rows[0], _id: 'page-' + i }));
  const run = last => readProjectRegistrationRows({
    query: async sql => sql.endsWith('OFFSET 0') ? page : last, listRows: assert.fail,
  }, registrations, 0);
  const good = await run([rows[1]]);
  assert.equal(good.length, 1001);
  assert.deepEqual(good.at(-1), { 活动ID: 'A', 报名状态: '候补', 场次ID: 's' });
  for (const bad of [[page[4]], [rows[3]], [{}], null, Object.assign([], { readMeta: { truncated: true } })]) {
    await assert.rejects(run(bad), { code: 'public_registration_read_unavailable' });
  }
  let calls = 0;
  await assert.rejects(readProjectRegistrationRows({ query: async () => {
    calls++;
    return page.map(row => ({ ...row, _id: calls + row._id }));
  } }, registrations, 0), { statusCode: 503 });
  assert.equal(calls, 6);
  const stop = new AbortController();
  await assert.rejects(withRequestBudget(() => readProjectRegistrationRows({
    query: async () => { stop.abort(); return []; },
  }, registrations, 0), { signal: stop.signal }), { code: 'external_request_cancelled' });
});
