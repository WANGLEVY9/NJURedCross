import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../server.js', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
function section(from, until) {
  const start = source.lastIndexOf(from);
  const end = source.indexOf(until, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}
const review = section('    const communitySubmissionReview =', "    if (req.method === 'POST' && url.pathname === '/api/community/consent')");
const helpers = section('async function markMissingBlessings(', 'async function readWarmthBlacklist(');
const lock = section('const keyedLocks = new Map();', 'async function delay(');
const url = new URL('http://127.0.0.1/api/community/submissions/S1/review');

function fixture({ state = '待审核', fail, previous, delivery = '随机匹配' } = {}) {
  const submission = { _id: 'row', 投稿ID: 'S1', 项目: 'birthday', 内容: '合成祝福', 提交人: 'sample-author',
    状态: state, 投递方式: delivery, 审核人: 'initial-reviewer', 审核时间: '2026-10-01T00:00:00.000Z', 审核意见: '原意见' };
  const library = previous ? [{ 投稿ID: 'S1', 状态: previous, 入库ID: 'existing', 分类: '一对一已发过的' }] : [];
  const writes = [], notices = [], audits = [];
  let nextFailure = fail;
  const client = {
    async updateRow(table, key, patch) {
      assert.equal(table, 'submissions');
      assert.equal(key, submission._id);
      writes.push('review');
      Object.assign(submission, patch);
    },
    async appendRow(table, row) {
      assert.equal(table, 'library');
      const mode = nextFailure;
      nextFailure = null;
      writes.push('append');
      if (mode === 'before') throw new Error('synthetic upstream error');
      if (mode !== 'silent') library.push({ ...row, _id: 'entry' });
      if (mode === 'after') throw new Error('synthetic lost receipt');
    },
  };
  const context = vm.createContext({
    client, communitySubmissionTable: 'submissions', blessingLibraryTable: 'library',
    submissionStatusPending: '待审核', submissionStatusApproved: '已通过', submissionStatusRejected: '已拒绝',
    LIBRARY_STATUS_ACTIVE: '在库', LIBRARY_CATEGORY_BY_DELIVERY: { 随机匹配: '一对一随机', 祝福仓库: '祝福仓库', 写给挚友: '写给挚友' },
    eventIdentifier: () => 'LIB-1', readJsonObject: async req => req.body,
    cleanText: text => text, optionalCleanText: text => text, assertRequestActive: () => {},
    readCommunitySubmissionById: async () => ({ ...submission }),
    scopedWarmthRows: async (_client, table, filter) => {
      assert.equal(table, 'library');
      if (nextFailure === 'read') throw new Error('synthetic incomplete read');
      const ids = [filter.投稿ID].flat();
      return library.filter(row => ids.includes(row.投稿ID));
    },
    recordAudit: async (_req, _session, action, id, result, meta) => audits.push({ action, id, result, meta }),
    notifyBirthdayReview: async (_row, patch, reviewedAt) => notices.push({ ...patch, reviewedAt }),
    json: (_res, status, body) => ({ status, body }),
  });
  vm.runInContext(lock + helpers + `
    const withWarmthLock = (_client, key, fn) => withKeyedLock(key, fn);
    globalThis.list = rows => markMissingBlessings(client, rows);
    globalThis.act = async (req, res, url, session) => { ${review} };
  `, context);
  const act = (extra = {}, username = 'operator') => context.act({
    method: 'POST', body: { decision: 'approve', note: '合成审核意见', ...extra },
  }, {}, url, { username });
  return { act, list: context.list, library, submission, writes, notices, audits };
}

for (const failure of ['before', 'silent']) {
  test('approval can recover one missing library entry after ' + failure + ' failure', async () => {
    const f = fixture({ fail: failure });
    const first = await f.act();
    assert.equal(first.status, 503);
    assert.equal(first.body.code, 'blessing_library_pending');
    assert.doesNotMatch(first.body.message, /synthetic/);
    assert.equal(f.submission.状态, '已通过');
    assert.equal(f.library.length, 0);
    assert.equal(f.notices.length, 0);
    const reviewCopy = { ...f.submission };
    const row = { id: 'S1', status: '已通过', delivery: '随机匹配', program: 'birthday' };
    await f.list([row]);
    assert.equal(row.libraryMissing, true);
    const repair = { recoverLibrary: true, note: '不要覆盖原意见' };
    const attempts = await Promise.all([f.act(repair, 'second-operator'), f.act(repair), f.act()]);
    assert.deepEqual(attempts.map(result => result.status), [200, 409, 409]);
    assert.deepEqual(f.writes, ['review', 'append', 'append']);
    assert.equal(f.library.length, 1);
    assert.equal(f.library[0].审核人, 'operator');
    assert.equal(f.library[0].入库时间, reviewCopy.审核时间);
    assert.equal(f.library[0].来源投稿人, 'sample-author');
    assert.equal(f.library[0].内容, reviewCopy.内容);
    assert.deepEqual(f.submission, reviewCopy);
    assert.equal(f.notices.length, 1);
    assert.equal(f.notices[0].审核意见, '合成审核意见');
    assert.deepEqual(f.audits.map(item => item.result), ['failed', 'success']);
    assert.doesNotMatch(JSON.stringify(f.audits), /合成审核意见|合成祝福|sample-author/);
  });
}

test('the original approve request can safely retry, including a lost append receipt', async () => {
  for (const delivery of ['祝福仓库', '随机匹配', '写给挚友']) {
    for (const fail of ['before', 'after']) {
      const f = fixture({ delivery, fail });
      if (fail === 'before') assert.equal((await f.act()).status, 503);
      assert.equal((await f.act()).status, 200);
      assert.equal((await f.act()).status, 409);
      assert.equal(f.library.length, 1);
      assert.equal(f.notices.length, 1);
      assert.equal(f.writes.filter(item => item === 'append').length, fail === 'before' ? 2 : 1);
    }
  }
});

test('the repair action never approves a pending submission or reactivates existing entries', async () => {
  for (const state of ['待审核', '需修改', '已拒绝']) {
    const f = fixture({ state });
    assert.equal((await f.act({ recoverLibrary: true })).status, 409);
    assert.deepEqual(f.writes, []);
  }
  for (const previous of ['在库', '作者已删除', '已撤下']) {
    const f = fixture({ state: '已通过', previous });
    const rows = [{ id: 'S1', program: 'birthday', status: '已通过', delivery: '随机匹配' }];
    await f.list(rows);
    assert.equal(rows[0].libraryMissing, undefined);
    assert.equal((await f.act({ recoverLibrary: true })).status, 409);
    assert.equal((await f.act()).status, 409);
    assert.deepEqual(f.writes, []);
    assert.equal(f.library[0].状态, previous);
    assert.equal(f.library[0].分类, '一对一已发过的');
    assert.equal(f.notices.length, 0);
  }
});

test('an unavailable library never authorizes a replacement, nor does an unsupported legacy delivery mode', async () => {
  const f = fixture({ state: '已通过', fail: 'read' });
  const row = { id: 'S1', status: '已通过', program: 'birthday', delivery: '随机匹配' };
  const rows = [row, { ...row, delivery: '' }, { ...row, status: '待审核' }, { ...row, program: 'morning' }];
  await f.list(rows);
  assert.deepEqual(rows.map(item => Boolean(item.libraryUnknown)), [true, false, false, false]);
  assert.equal(rows.some(item => item.libraryMissing), false);
  assert.equal((await f.act({ recoverLibrary: true })).status, 503);
  assert.deepEqual(f.writes, []);
  const legacy = fixture({ state: '已通过', delivery: '' });
  assert.equal((await legacy.act({ recoverLibrary: true })).status, 409);
  assert.deepEqual(legacy.writes, []);
});
