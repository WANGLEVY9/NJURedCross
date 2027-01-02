import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { createWriteCoordinator } from '../lib/materials/write-coordinator.js';
import { createWorkspaceRosterProvider } from '../lib/events/workspace-providers.js';
import { ACCOUNT_TABLE, accountFromRow } from '../lib/identity/store.js';
import { isAccountActive } from '../lib/permissions.js';
import { FEEDBACK_COLUMNS, FEEDBACK_TABLE, feedbackRoutes, isFeedbackBloodActivity,
  feedbackBloodPointIndex, feedbackActivityChoices } from '../lib/feedback/index.js';
import { displayRead, isDisplayRequest, withRequestReads } from '../lib/http/display-reads.js';
import { readPagedRows } from '../lib/http/paged-rows.js';

// Use the server's actual request scope and injected feedback callbacks. No server startup or live Base.
const source = (await readFile(new URL('../server.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
function definition(name) {
  const start = source.indexOf('async function ' + name + '(');
  assert.notEqual(start, -1, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
const start = source.indexOf("    if (\n      url.pathname === '/api/public/feedback'");
const end = source.indexOf("    if(['/api/volunteer/workflow'", start);
assert.ok(start >= 0 && end > start);
const wiring = ['api', 'listAllRows', 'loadAllRows', 'canViewFeedbackActivity', 'feedbackActivityOwnerRefs']
  .map(definition).join('\n') + '\nasync function dispatchApi(req,res,url) {\n' + source.slice(start, end) + '\n}\napi';
const PROJECTS = '活动项目表', ROOT = '/api/console/feedback';
const roster = id => JSON.stringify([{ accountId: id, region: 'nanjing', role: 'presidium', categories: [] }]);
const ids = result => result.items.map(row => row.id);

async function fixture(t, { beforeRoster, withSharedWriteLock = task => task() } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'feedback-reads-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'roles.json');
  await writeFile(file, roster('chair'));
  const counters = { roster: 0, scans: 0, writes: 0 };
  const calls = [];
  const rows = {
    [ACCOUNT_TABLE]: ['alpha', 'bravo', 'chair', 'root'].map(name => ({
      _id: 'row-' + name, 账号ID: name, 登录名: name, 真实姓名: name + '姓名',
      密码哈希: 'synthetic', 邮箱已验证: '已验证', 学号: '123456', 状态: '启用',
      角色: name === 'root' ? 'super_admin' : 'platform_admin', 权限范围: 'events',
    })),
    [PROJECTS]: Array.from({ length: 24 }, (_, i) => ({
      _id: 'project-' + i, 活动ID: 'EVT-' + i, 负责人: i % 2 === 0 ? 'alpha' : 'bravo',
    })),
    [FEEDBACK_TABLE]: Array.from({ length: 24 }, (_, i) => ({
      _id: 'F-' + i, 分类: '活动', 状态: '已解决', 关联活动ID: 'EVT-' + i,
      提交人标识: 'alpha', 反馈内容: '合成反馈' + i,
    })),
  };
  const client = {
    async getMetadata() {
      return { tables: [{ name: FEEDBACK_TABLE, columns: FEEDBACK_COLUMNS.map(name => ({ name, type: 'text' })) }] };
    },
    async listRows(table, _view, _order, _convert, offset, limit) {
      calls.push(table);
      return structuredClone(rows[table].slice(offset, offset + limit));
    },
    async getRow(table, id) { return rows[table].find(row => row._id === id); },
    async updateRow(table, id, patch) {
      counters.writes++;
      Object.assign(await this.getRow(table, id), patch);
    },
  };
  const accounts = new Map(rows[ACCOUNT_TABLE].map(row => [row.登录名, accountFromRow(row)]));
  accounts.values = () => { counters.scans++; return Map.prototype.values.call(accounts); };
  const provider = createWorkspaceRosterProvider({ getIdentityBase: async () => client, getPath: () => file });
  const api = runInNewContext(wiring, {
    withRequestReads, displayRead, readPagedRows, rowsReadMs: () => 30_000, feedbackRoutes,
    eventProjectTable: PROJECTS, accountsByUsername: accounts, getBase: async () => client,
    getWorkspaceRoster: async () => { counters.roster++; await beforeRoster?.(counters.roster, file); return provider(); },
    getPublicEvents: async () => rows[PROJECTS].map(row => ({ eventId: row.活动ID })),
    isFeedbackBloodActivity, feedbackBloodPointIndex, feedbackActivityChoices, publicBaseUrl: 'https://fixture.invalid',
    requireConsoleAccess: req => req.session, isAccountActive, getSession: req => req.session,
    json: (_res, status, payload) => { assert.equal(status, 200); return payload; },
    withSharedWriteLock, readJson: async req => req.body, recordAudit: async () => {},
    requireCsrf: () => true, enforcePublicLimit: (_req, name) => assert.equal(name, 'feedback-update'),
    resolveFeedbackContactEmail: assert.fail, resolveFeedbackReplyEmail: assert.fail,
  });
  function request(username, id) {
    const session = { username, role: accounts.get(username).role };
    const url = new URL(ROOT + (id ? '/' + id : ''), 'http://synthetic');
    return api({ session, method: id ? 'PATCH' : 'GET', body: { resolved: false } }, {}, url);
  }
  return { request, counters, calls, rows, accounts, file, api };
}

test('editing my feedback enters the server write coordinator once and still enforces the current version', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'feedback-write-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const lock = await createWriteCoordinator(join(dir, 'test.sqlite'), { waitMs: 400, retryMs: 5 });
  let attempts = 0;
  const f = await fixture(t, { withSharedWriteLock: task => { attempts++; return lock(task); } });
  const session = { username: 'alpha' };
  const url = new URL('http://synthetic/api/public/feedback/mine');
  f.accounts.set('alpha', { ...f.accounts.get('alpha'), accountId: 'alpha', emailVerified: true });
  const row = f.rows[FEEDBACK_TABLE][0];
  Object.assign(row, { 来源: '活动平台成员', 反馈ID: 'FDB-mine', 状态: '待解决' });
  const { feedbacks } = await f.api({ session, method: 'GET' }, {}, url);
  assert.equal(attempts, 0);
  const body = { content: '修改后的反馈', expectedVersion: feedbacks[0].version };
  const edit = () => f.api({ session, method: 'PATCH', body }, {}, new URL(url + '/FDB-mine'));
  const result = await edit();
  assert.equal(attempts, 1);
  assert.equal(result.feedback.content, body.content);
  await assert.rejects(edit(), { statusCode: 409 });
  assert.equal(f.counters.writes, 1);
  const list = await f.request('root');
  assert.equal(list.items.find(item => item.id === 'F-0').content, body.content);
});

test('a feedback list uses one fresh read per table and still checks the file for each distinct activity', async t => {
  assert.equal(isDisplayRequest('GET', ROOT), false);
  const f = await fixture(t);
  f.rows[FEEDBACK_TABLE].push({ ...f.rows[FEEDBACK_TABLE][0], _id: 'repeat' });
  const response = await f.request('alpha');
  assert.deepEqual(ids(response), [...Array.from({ length: 12 }, (_, i) => 'F-' + i * 2), 'repeat']);
  assert.deepEqual(f.calls, [FEEDBACK_TABLE, ACCOUNT_TABLE, PROJECTS]);
  assert.deepEqual(f.counters, { roster: 24, scans: 1, writes: 0 });
});

test('role changes apply during a single list read, and invalid role files do not grant access', async t => {
  const f = await fixture(t, { beforeRoster: async (n, file) => {
    if (n === 1) await writeFile(file, roster('alpha'));
    if (n === 2) await writeFile(file, roster('chair'));
  } });
  f.rows[FEEDBACK_TABLE] = f.rows[FEEDBACK_TABLE].filter(row => ['F-1', 'F-3'].includes(row._id));
  assert.deepEqual(ids(await f.request('alpha')), ['F-1']);
  assert.deepEqual(f.calls, [FEEDBACK_TABLE, ACCOUNT_TABLE, PROJECTS]);
  await writeFile(f.file, '{');
  await assert.rejects(f.request('alpha'), { code: 'workspace_roster_unavailable' });
  await writeFile(f.file, roster('chair'));
  assert.deepEqual(ids(await f.request('alpha')), []);
});

test('concurrent viewers have separate snapshots and later reads and edits see new ownership', async t => {
  const f = await fixture(t);
  const [left, right] = await Promise.all([f.request('alpha'), f.request('bravo')]);
  assert.equal(left.items.length, 12);
  assert.equal(right.items.length, 12);
  assert.ok(ids(left).every(id => !ids(right).includes(id)));
  for (const table of [ACCOUNT_TABLE, PROJECTS]) assert.equal(f.calls.filter(name => name === table).length, 2);
  f.rows[PROJECTS][0].负责人 = 'bravo';
  await assert.rejects(f.request('alpha', 'F-0'), { statusCode: 404 });
  assert.equal(f.counters.writes, 0);
  assert.equal((await f.request('bravo', 'F-0')).item.resolved, false);
  assert.equal(f.counters.writes, 1);
  assert.ok(!ids(await f.request('alpha')).includes('F-0'));
  assert.equal((await f.request('bravo')).items.find(row => row.id === 'F-0').resolved, false);
  for (const table of [ACCOUNT_TABLE, PROJECTS]) assert.equal(f.calls.filter(name => name === table).length, 6);
});

test('super admins need no activity roster and contact matching preserves first ID, then first normalized email', async t => {
  const f = await fixture(t);
  f.accounts.set('early', { accountId: 'first', email: ' First@Example.invalid ', realName: '先出现的邮箱' });
  f.accounts.set('late', { accountId: 'target', email: 'first@example.invalid', displayName: '先出现的编号' });
  f.accounts.set('last', { accountId: 'target', email: 'other@example.invalid', realName: '后出现的编号' });
  f.rows[FEEDBACK_TABLE] = ['target', 'missing', ''].map((id, i) => ({
    ...f.rows[FEEDBACK_TABLE][i], 提交人标识: id, 反馈人邮箱: i < 2 ? ' FIRST@example.invalid ' : '',
  }));
  const result = await f.request('root');
  assert.deepEqual(result.items.map(item => item.contactName), ['先出现的编号', '先出现的邮箱', '']);
  assert.deepEqual(f.calls, [FEEDBACK_TABLE]);
  assert.deepEqual(f.counters, { roster: 0, scans: 1, writes: 0 });
  f.accounts.get('late').displayName = '已更新';
  assert.equal((await f.request('root')).items[0].contactName, '已更新');
  assert.equal(f.counters.scans, 2);
});
