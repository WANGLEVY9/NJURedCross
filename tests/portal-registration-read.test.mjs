import assert from 'node:assert/strict';
import test from 'node:test';
import { WF, createWorkflow } from '../lib/events/workflow.js';
import { BLOOD_SOURCE_TABLE, generatedBloodEvents } from '../lib/events/blood-source.js';
import { projectWorkflowEvents } from '../lib/events/public-workflow.js';
import { publicWorkflowEvents } from '../lib/events/public-workflow-events.js';
import { readPublicRegistrationRows } from '../lib/events/public-registration-rows.js';
import { withDisplayReads, invalidateDisplayReads } from '../lib/http/display-reads.js';
import { withRequestBudget } from '../lib/http/request-budget.js';
import { rowsByValues, RowsLimitExceeded } from '../lib/http/rows-by-values.js';

const now = Date.parse('2026-10-09T10:00:00+08:00');
const seats = ['OWN', 'OTHER', null, null, null, null].map((key, i) => ({
  _id: 'seat' + i, 日期: '2026-10-12', 点位: '新街口中央', 活动时间: '上午 11~15点', 周次: 46,
  ...(key ? { 网站报名ID: key } : {}),
}));
const id = generatedBloodEvents(seats, now)[0]['活动ID'];
const items = ['已确认', '已签到', '待筛选', '已撤回', '未入选', '已请假'].map((status, i) => ({
  _id: 'r' + i, 活动ID: id, 报名ID: i === 0 ? 'OWN' : 'registration-' + i, 报名状态: status,
  学号: 'fake-id', 姓名: '测试同学', 邮箱: 'example@example.invalid', 请假原因: { text: 'private' },
}));
function adapter(registrations = items) {
  const calls = { sql: [], tables: [] };
  return {
    calls,
    async listRows(name) {
      calls.tables.push(name);
      return name === WF.registrations ? structuredClone(registrations) : name === BLOOD_SOURCE_TABLE ? structuredClone(seats) : [];
    },
    async query(sql) {
      calls.sql.push(sql);
      // Even if an adapter includes extra columns they must be discarded.
      return structuredClone(registrations.slice(0,3));
    },
  };
}

test('both public views preserve blood seats, approval and source deduplication without fetching private columns', async () => {
  const base = adapter();
  const workflow = createWorkflow(base, { now: () => now, bloodSourceTable: BLOOD_SOURCE_TABLE });
  const narrow = await workflow.publicRead({ catalogueOnly: true });
  assert.equal(base.calls.tables.filter(t => t === WF.registrations).length, 0);
  assert.deepEqual(base.calls.sql, [
    "SELECT `_id`, `活动ID`, `报名状态`, `报名ID` FROM `网站活动报名总表` WHERE `报名状态` IN ('已确认','已签到','待筛选') ORDER BY `_id` LIMIT 1000 OFFSET 0",
  ]);
  assert.equal(narrow.events.length, 1);
  assert.equal(JSON.parse(narrow.events[0]['报名页配置']).sourceOccupied, 1);
  assert.deepEqual(narrow.registrations, items.slice(0, 3).map(({ 活动ID, 报名状态 }) => ({ 活动ID, 报名状态 })));
  assert.doesNotMatch(JSON.stringify(narrow.registrations), /OWN|姓名|学号|邮箱|请假原因|_id|报名ID/);
  const full = await workflow.publicRead();
  assert.equal(base.calls.tables.filter(t => t === WF.registrations).length, 1);
  assert.equal(base.calls.sql.length, 1);
  assert.equal(full.registrations[0].姓名, '测试同学');
  assert.equal(full.registrations.length, items.length);
  const project = ({ events, registrations }) => projectWorkflowEvents(events, registrations, now);
  assert.ok(project(narrow).length > 0);
  assert.deepEqual(project(narrow), project(full));
  assert.deepEqual(publicWorkflowEvents(narrow, now), publicWorkflowEvents(full, now));
});

test('full pages continue, overlapping pages and truncated reads are rejected, errors never scan the table', async () => {
  const page = Array.from({ length: 1000 }, (_, i) => ({ ...items[0], _id: 'row' + i }));
  const read = second => readPublicRegistrationRows({
    query: async sql => sql.endsWith('OFFSET 0') ? page : second, listRows: assert.fail,
  }, 0);
  assert.equal((await read([page.at(-1), items[0]])).length, 1001);
  for (const bad of [[], [page[123]], [page.at(-1), page[123]], [page.at(-1), {}],
    [page.at(-1), { ...items[0], 报名状态: '已撤回' }],
    Object.assign([], { readMeta: { truncated: true } }), null, 'raw DB error']) {
    await assert.rejects(read(bad), { statusCode: 503, code: 'public_registration_read_unavailable' });
  }
  const fail = async () => { throw new Error('token-value fake user'); };
  await assert.rejects(readPublicRegistrationRows({ query: fail, listRows: assert.fail }, 0),
    e => e.statusCode === 503 && !/token|fake/.test(e.message));
});

test('public registrations probe the exact 100000-row cap without extending default queries', async () => {
  const rows = Array.from({ length: 100_000 }, (_, i) => ({ _id: 'r' + i, 活动ID: id, 报名状态: '已确认' }));
  const calls = [];
  const base = {
    listRows: assert.fail,
    async query(sql) {
      const [, limit, offset] = / LIMIT (\d+) OFFSET (\d+)$/.exec(sql);
      calls.push([Number(limit), Number(offset)]);
      return rows.slice(Number(offset), Number(offset) + Number(limit));
    },
  };
  assert.equal((await readPublicRegistrationRows(base, 0)).length, 100_000);
  assert.equal(calls.length, 102);
  assert.deepEqual(calls.slice(-2), [[100, 99_900], [1, 100_000]]);

  calls.length = 0;
  rows.push({ _id: 'overflow', 活动ID: id, 报名状态: '已确认' });
  await assert.rejects(readPublicRegistrationRows(base, 0), { statusCode: 503, code: 'public_registration_read_unavailable' });
  assert.equal(calls.length, 102);
  assert.deepEqual(calls.at(-1), [1, 100_000]);

  calls.length = 0;
  await assert.rejects(rowsByValues(base, WF.registrations, '报名状态', ['已确认']), RowsLimitExceeded);
  assert.equal(calls.length, 100);
  assert.deepEqual(calls.at(-1), [1000, 99_000]);
});

test('a display burst shares one narrow read, invalidation and a lost transport cannot poison the cache', async () => {
  const base = adapter();
  const read = () => withDisplayReads(() => readPublicRegistrationRows(base, 30_000));
  await Promise.all(Array.from({ length: 24 }, read));
  assert.equal(base.calls.sql.length, 1);
  invalidateDisplayReads([WF.registrations]);
  await read();
  assert.equal(base.calls.sql.length, 2);
  const stop = new AbortController();
  const transport = { query: async () => { stop.abort(); return []; } };
  await assert.rejects(withRequestBudget(() => readPublicRegistrationRows(transport, 0), { signal: stop.signal }));
});

test('legacy adapters and the rollback setting keep both public seat counts aligned when row caches expire separately', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const keys = ['PLATFORM_PUBLIC_REGISTRATION_READ', 'PLATFORM_MANAGEMENT_READ_MS', 'PLATFORM_DISPLAY_STALE_MS'];
  const old = new Map(keys.map(key => [key, process.env[key]]));
  try {
    process.env.PLATFORM_MANAGEMENT_READ_MS = '30000';
    process.env.PLATFORM_DISPLAY_STALE_MS = '15000';
    for (const legacy of [true, false]) {
      if (legacy) delete process.env.PLATFORM_PUBLIC_REGISTRATION_READ;
      else process.env.PLATFORM_PUBLIC_REGISTRATION_READ = 'rows';
      for (const initial of ['已确认', '已撤回']) await t.test((legacy ? 'legacy' : 'rows') + ' from ' + initial, async () => {
        const registrations = structuredClone(items);
        registrations[0].报名状态 = initial;
        const base = adapter(registrations);
        if (legacy) delete base.query;
        const w = createWorkflow(base, { now: Date.now, bloodSourceTable: BLOOD_SOURCE_TABLE });
        const read = () => withDisplayReads(() => w.publicRead({ catalogueOnly: true }));
        // A separate event edit rebuilds the projection but keeps the original registration rows.
        await withDisplayReads(() => w.overview());
        t.mock.timers.tick(22_000);
        invalidateDisplayReads([WF.events]);
        const warm = await read();
        assert.equal(base.calls.tables.filter(name => name === WF.registrations).length, 1);
        assert.equal(publicWorkflowEvents(warm, Date.now())[0].remaining, 2);
        // The source seat stays occupied. At 46s the raw rows have expired (30s + 15s stale),
        // while the 24s-old event projection would still be fresh.
        registrations[0].报名状态 = initial === '已确认' ? '已撤回' : '已确认';
        t.mock.timers.tick(24_000);
        const data = await read();
        assert.equal(base.calls.sql.length, 0);
        assert.equal(base.calls.tables.filter(name => name === WF.registrations).length, 2);
        assert.equal(data.registrations[0].报名状态, registrations[0].报名状态);
        assert.doesNotMatch(JSON.stringify(data.registrations), /OWN|姓名|学号|邮箱|请假原因|_id|报名ID/);
        assert.equal(publicWorkflowEvents(data, Date.now())[0].remaining, 2);
        assert.equal(projectWorkflowEvents(data.events, data.registrations, Date.now())[0].remaining, 2);
        assert.equal(JSON.parse(data.events[0]['报名页配置']).sourceOccupied, initial === '已确认' ? 2 : 1);
      });
    }
  } finally {
    for (const [key, value] of old) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
