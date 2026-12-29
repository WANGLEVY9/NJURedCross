import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAttachmentRefs } from '../lib/attachment/store.js';
import { readPortalMemberRows } from '../lib/portal-member-rows.js';
import { withRequestBudget } from '../lib/http/request-budget.js';
import { withDisplayReads, invalidateDisplayReads, displayRead, clearDisplayReads } from '../lib/http/display-reads.js';
import { readPagedRows } from '../lib/http/paged-rows.js';
import { serverFunctions } from './helpers/server-functions.mjs';
import { json } from '../lib/http/response.js';
import { portalLoopback } from './helpers/portal-loopback.mjs';
import { createPortalMePreview, PORTAL_ME_PREVIEW_MEMBER } from '../scripts/preview-portal-me-fixtures.mjs';

const registration = '活动报名表', submission = '宣传投稿表';
const project = '活动项目表', session = '活动场次表';
const registrationRow = (i, ref = 'user-' + i) => ({
  _id: 'r' + i, 报名ID: 'R' + i, 参与者引用: ref, 活动ID: 'A', 场次ID: 'S',
  报名状态: '已确认', 候补序号: '1', 提交时间: '2026-04-01', 报名答案: 'NEVER_PUBLIC',
});
const submissionRow = (i, ref = 'account-' + i) => ({
  _id: 's' + i, 投稿ID: 'P' + i, 投稿人引用: ref, 类别: '文字', 标题: '投稿' + i,
  来源: '公众投稿', 审核状态: '需修改', 审核意见: '意见' + i, 提交时间: '2026-03-09',
  附件引用: '["x", "x", "y", 0]', 联系邮箱: 'NEVER_PUBLIC', 正文: 'NEVER_PUBLIC',
});
const read = (client, aliases, ttl = 5000) => withDisplayReads(() =>
  readPortalMemberRows(client, registration, aliases, assert.fail, ttl));
const failure = error => error.statusCode === 503 && error.code === 'portal_member_read_unavailable'
  && !error.message.includes('NEVER_PUBLIC');
test.afterEach(clearDisplayReads);

function fixture({ legacy = false, ttl = 5000, http = false } = {}) {
  const sql = [], scans = [], accountsByUsername = new Map();
  const tables = {
    [registration]: [], [submission]: [],
    [project]: [{ 活动ID: 'A', 活动名称: '活动甲', 状态: '报名中' }],
    [session]: [{ 场次ID: 'S', 开始时间: '2026-04-10', 地点: '本部' }],
  };
  for (let i = 0; i < 48; i++) {
    accountsByUsername.set('user-' + i, { accountId: 'account-' + i });
    tables[registration].push(registrationRow(i), registrationRow('extra-' + i, 'account-' + i));
    tables[submission].push(submissionRow(i), { ...submissionRow('extra-' + i, 'user-' + i), 来源: '控制台' });
  }
  const client = {
    async query(text) {
      sql.push(text);
      const refs = Array.from(text.matchAll(/'([^']+)'/g), m => m[1]);
      assert.ok(refs.length > 0 && refs.length <= 100);
      const table = text.includes('FROM `活动报名表`') ? registration : submission;
      return tables[table].filter(row => refs.includes(row.参与者引用 || row.投稿人引用));
    },
    async listRows(table, _view, _order, _convert, start, limit) {
      scans.push(table);
      return structuredClone(tables[table].slice(start, start + limit));
    },
  };
  if (legacy) delete client.query;
  const methods = serverFunctions([
    'portalRoutes', 'readPublicSubmissions', 'byDateDesc', 'toFiniteNumber', 'reviewFromRow',
    'reviewDecisionFromStatus', 'ownsBusinessRef', 'businessAccountRef', 'readOutreachSubmissionRows',
    'safeRows', 'stateRows', 'listAllRows', 'loadAllRows',
  ], {
    accountsByUsername, getBase: async () => client, requirePortalSession: (req, res) => {
      if (!http) return req.session;
      const username = req.headers['x-test-session'];
      if (accountsByUsername.has(username)) return { username };
      json(res, 401, { ok: false });
      return null;
    },
    sessionPayload: info => ({ user: { username: info.username } }), rowsReadMs: () => ttl,
    eventRegistrationTable: registration, eventProjectTable: project, eventSessionTable: session,
    outreachSubmissionTable: submission, readPortalMemberRows, parseAttachmentRefs, displayRead, readPagedRows,
    readWarmthInterests: async (_base, filter) => [{ id: 'own', participantRef: filter.参与者标识[1] }, { id: 'not-mine', participantRef: 'other' }],
    publicSubmissionSource: '公众投稿', submissionStatusPending: '待审核', submissionStatusReturned: '需修改',
    submissionStatusApproved: '已通过', submissionStatusRejected: '已拒绝',
    json: http ? json : (_res, status, body) => { assert.equal(status, 200); return JSON.parse(JSON.stringify(body)); },
  });
  return {
    tables, client, scans, sql, route: methods.portalRoutes,
    request: (i, query = '') => withDisplayReads(() => methods.portalRoutes(
      { method: 'GET', session: i === null ? null : { username: 'user-' + i } }, {},
      new URL('/api/portal/me' + query, 'http://local.invalid'))),
  };
}

test('private HTTP responses keep no-store and ownership across users and an unauthenticated follow-up', async t => {
  const f = fixture({ http: true });
  const get = await portalLoopback(t, f.route);
  const path = '/api/portal/me?accountId=account-47';
  const requests = Array.from({ length: 12 }, (_, i) => get(path, { 'x-test-session': 'user-' + i, 'accept-encoding': 'br' }));
  for (const [i, res] of (await Promise.all(requests)).entries()) {
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.has('content-encoding'), false);
    const body = await res.json();
    assert.equal(body.account.username, 'user-' + i);
    assert.equal(body.submissions[0].id, 'P' + i);
    assert.deepEqual(body.registrations.map(item => item.code), ['R' + i, 'Rextra-' + i]);
    assert.doesNotMatch(JSON.stringify(body), /NEVER_PUBLIC|account-47/);
  }
  const before = f.sql.length;
  const signedOut = await get(path);
  assert.equal(signedOut.status, 401);
  assert.equal(signedOut.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await signedOut.json(), { ok: false });
  assert.equal(f.sql.length, before);
});

test('timeouts and upstream failures produce safe errors over HTTP and an invalidated pending read can recover', async t => {
  const f = fixture({ http: true });
  let ms = 25;
  const get = await portalLoopback(t, f.route, () => ms);
  const logs = [];
  t.mock.method(console, 'error', (...args) => logs.push(args.join(' ')));
  const request = () => get('/api/portal/me?accountId=NEVER_PUBLIC', { 'x-test-session': 'user-0' });
  const query = f.client.query;
  const gate = Promise.withResolvers();
  f.client.query = async sql => { await gate.promise; return query(sql); };
  try {
    const timeout = await request();
    assert.equal(timeout.status, 503);
    assert.equal((await timeout.json()).code, 'external_request_timeout');
  } finally {
    invalidateDisplayReads([registration, submission]);
    gate.resolve();
  }
  ms = 5000;
  f.client.query = async () => { throw Error('NEVER_PUBLIC'); };
  const failure = await request();
  assert.equal(failure.status, 503);
  assert.equal(failure.headers.get('cache-control'), 'no-store');
  const payload = await failure.json();
  assert.equal(payload.code, 'portal_member_read_unavailable');
  assert.doesNotMatch(JSON.stringify([logs, payload]), /NEVER_PUBLIC|user-0|account-0/);
  f.client.query = query;
  assert.equal((await request()).status, 200);
});

test('the browser preview loads the production member route and returns only the synthetic owner’s data', async () => {
  const rows = {};
  let response;
  const preview = await createPortalMePreview({
    rows, getSession: () => ({ username: PORTAL_ME_PREVIEW_MEMBER, role: 'member' }),
    base: { async listRows(table, _view, _order, _convert, start, limit) {
      return rows[table].slice(start, start + limit);
    } },
    json: (_res, status, body) => { assert.equal(status, 200); response = JSON.parse(JSON.stringify(body)); },
  });
  const url = new URL('http://fixture.invalid/api/portal/me');
  assert.equal(await preview.handle({ method: 'GET' }, {}, url), true);
  assert.equal(response.registrations.length, 3);
  assert.equal(response.submissions.length, 2);
  assert.doesNotMatch(JSON.stringify(response), /REG-ME-PREVIEW-X|SUB-ME-PREVIEW-X|SUB-ME-PREVIEW-03/);
});

test('24 authenticated viewers share only narrow storage work, never each other’s registrations or submissions', async () => {
  const f = fixture(), old = fixture({ legacy: true });
  const results = await Promise.all(Array.from({ length: 24 }, (_, i) => f.request(i, '?accountId=account-47')));
  assert.deepEqual(f.scans.sort(), [project, session].sort());
  assert.equal(f.sql.length, 2);
  for (const sql of f.sql) assert.doesNotMatch(sql, /SELECT \*|正文|邮箱|报名答案|姓名|学号|account-47/);
  for (const [i, payload] of results.entries()) {
    assert.deepEqual(payload, await old.request(i));
    assert.equal(payload.account.username, 'user-' + i);
    assert.deepEqual(payload.registrations.map(r => r.code), ['R' + i, 'Rextra-' + i]);
    assert.deepEqual(payload.submissions, [{ id: 'P' + i, title: '投稿' + i, category: '文字', status: '需修改',
      submittedAt: '2026-03-09', reviewNote: '意见' + i, attachmentCount: 2 }]);
    assert.deepEqual(payload.stats, { registrations: 2, submissions: 1, enrollments: 1 });
    assert.doesNotMatch(JSON.stringify(payload), /NEVER_PUBLIC|not-mine/);
  }
});

test('signed out and warmth-only calls skip private tables, and cached summaries invalidate by table', async () => {
  const f = fixture();
  assert.equal(await f.request(null), undefined);
  assert.deepEqual((await f.request(1, '?view=warmth')).enrollments, [{ id: 'own' }]);
  assert.deepEqual(f.sql, []);
  assert.deepEqual(f.scans, []);
  await Promise.all(Array.from({ length: 24 }, () => f.request(1)));
  await f.request(1);
  assert.equal(f.sql.length, 2);
  invalidateDisplayReads(['无关表']);
  await f.request(1);
  assert.equal(f.sql.length, 2);
  f.tables[submission][2].标题 = '已更新';
  invalidateDisplayReads([submission]);
  assert.equal((await f.request(1)).submissions[0].title, '已更新');
  assert.equal(f.sql.length, 3);
  f.tables[registration][2].报名状态 = '已取消';
  invalidateDisplayReads([registration]);
  assert.equal((await f.request(1)).registrations[0].status, '已取消');
  assert.equal(f.sql.length, 4);
});

test('identical references on separate Bases stay separate and disabled TTL never joins queued reads', async () => {
  const first = fixture(), second = fixture();
  second.tables[registration][0].报名ID = 'OTHER';
  const [a, b] = await Promise.all([first.request(0), second.request(0)]);
  assert.equal(a.registrations[0].code, 'R0');
  assert.equal(b.registrations[0].code, 'OTHER');
  const uncached = fixture({ ttl: 0 });
  await Promise.all([uncached.request(1), uncached.request(1)]);
  assert.equal(uncached.sql.length, 4);
});

test('a burst larger than a batch is bounded and each member keeps their own result', async () => {
  const f = fixture();
  const results = await Promise.all(Array.from({ length: 48 }, (_, index) => f.request(index)));
  assert.equal(f.sql.length, 4);
  results.forEach((item, index) => {
    assert.equal(item.submissions[0].id, 'P' + index);
    assert.deepEqual(item.registrations.map(r => r.code), ['R' + index, 'Rextra-' + index]);
  });
});

test('the explicit compatibility mode takes only complete row snapshots and preserves the public contract', async t => {
  const saved = process.env.PLATFORM_PORTAL_READ_MODE;
  t.after(() => {
    if (saved === undefined) delete process.env.PLATFORM_PORTAL_READ_MODE;
    else process.env.PLATFORM_PORTAL_READ_MODE = saved;
  });
  const expected = await fixture().request(0);
  process.env.PLATFORM_PORTAL_READ_MODE = 'rows';
  const f = fixture();
  assert.deepEqual(await f.request(0), expected);
  assert.deepEqual(f.sql, []);
  assert.deepEqual(f.scans.sort(), [registration, project, session, submission].sort());
});

test('paginated results are complete, extra columns are dropped and bad or overlapping pages are never reused', async () => {
  const page = Array.from({ length: 1000 }, (_, i) => registrationRow(i, 'own'));
  const last = [registrationRow(1000, 'own')];
  for (const bad of [null, [page[2]], [{ _id: 'other' }], [registrationRow(1001, 'another')], [{}],
    Object.assign([], { readMeta: { truncated: true } }), Error('NEVER_PUBLIC')]) {
    let broken = true;
    const client = { query: async sql => {
      if (sql.endsWith('OFFSET 0')) return page;
      assert.match(sql, /OFFSET 1000$/);
      if (broken && bad instanceof Error) throw bad;
      return broken ? bad : last;
    } };
    await assert.rejects(read(client, ['own']), failure);
    broken = false;
    const rows = await read(client, ['own']);
    assert.equal(rows.length, 1001);
    assert.doesNotMatch(JSON.stringify(rows), /NEVER_PUBLIC|_id/);
  }
});

test('unsupported aliases use bounded exact matching, never SQL, and known SQL failures never trigger scanning', async () => {
  for (const ref of ["old'user", 'old\\user', 'old`key', 'bad\nname', 'x'.repeat(201)]) {
    let calls = 0;
    const fallback = async () => { calls++; return [registrationRow(1, ref), registrationRow(2)]; };
    const result = await readPortalMemberRows({ query: assert.fail }, registration, [ref], fallback, 5000);
    assert.equal(calls, 1);
    assert.equal(result.length, 1);
    assert.equal(result[0].参与者引用, ref);
  }
  for (const refs of [[], [''], [null], ['a', 'b', 'c']]) await assert.rejects(read({}, refs), failure);
  await assert.rejects(readPortalMemberRows({}, 'unlisted', ['user'], assert.fail, 0), failure);
  await assert.rejects(readPortalMemberRows({}, registration, ['user'], async () =>
    Object.assign([], { readMeta: { truncated: true } }), 0), { code: 'incomplete_operational_data' });
  const f = fixture();
  f.client.query = async () => { throw Error('NEVER_PUBLIC'); };
  await assert.rejects(f.request(0), failure);
  assert.deepEqual(f.scans.sort(), [project, session].sort());
});

test('a large member cannot exhaust another member’s row allowance, and the last probe reads only one row', async () => {
  for (const size of [5000, 5001]) {
    const rows = [...Array.from({ length: size }, (_, i) => registrationRow(i, 'large')), registrationRow('small', 'small')];
    const calls = [];
    const client = { async query(sql) {
      calls.push(sql);
      const refs = Array.from(sql.matchAll(/'([^']+)'/g), m => m[1]);
      const [, count, start] = sql.match(/LIMIT (\d+) OFFSET (\d+)$/).map(Number);
      return rows.filter(row => refs.includes(row.参与者引用)).slice(start, start + count);
    } };
    const [large, small] = await Promise.allSettled([read(client, ['large']), read(client, ['small'])]);
    if (size === 5000) assert.equal(large.value.length, size);
    else assert.ok(failure(large.reason));
    assert.deepEqual(small.value.map(row => row.报名ID), ['Rsmall']);
    assert.equal(calls.length, 13);
    assert.equal(calls.filter(sql => sql.endsWith('LIMIT 1 OFFSET 5000')).length, 2);
    assert.equal((await read(client, ['small'])).length, 1);
    assert.equal(calls.length, 13);
  }
});

test('a failed upstream query is never retried by splitting a batch', async () => {
  let calls = 0;
  const client = { async query() { calls++; throw Error('条件查询超过读取上限'); } };
  const results = await Promise.allSettled([read(client, ['one']), read(client, ['two'])]);
  assert.ok(results.every(result => failure(result.reason)));
  assert.equal(calls, 1);
});

test('a cancelled member cannot poison another waiter, and a pre-write result cannot refill a refreshed projection', async () => {
  const started = Promise.withResolvers(), gate = Promise.withResolvers();
  const controller = new AbortController();
  let calls = 0;
  const client = { async query() {
    if (++calls === 1) { started.resolve(); return gate.promise; }
    return [registrationRow('fresh', 'u')];
  } };
  const first = withRequestBudget(() => read(client, ['u']), { signal: controller.signal });
  const other = read(client, ['v']);
  await started.promise;
  controller.abort();
  await assert.rejects(first, { code: 'external_request_cancelled' });
  invalidateDisplayReads([registration]);
  assert.equal((await read(client, ['u']))[0].报名ID, 'Rfresh');
  gate.resolve([registrationRow('old', 'u'), registrationRow('other', 'v')]);
  assert.equal((await other)[0].报名ID, 'Rother');
  assert.equal((await read(client, ['u']))[0].报名ID, 'Rfresh');
  assert.equal(calls, 2);
});
