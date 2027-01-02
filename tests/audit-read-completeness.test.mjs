import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { auditPage, auditWindow } from '../lib/audit/log-page.js';

const source = (await readFile(new URL('../server.js', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const start = source.indexOf('const AUDIT_COLUMNS = [');
const end = source.indexOf('/* --- 宣传投稿表', start);
assert.ok(start >= 0 && end > start);

function fixture(rows, { fail = false, query } = {}) {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (fail) throw new Error('upstream unavailable');
      if (query) return query(sql);
      const limit = Number(/LIMIT (\d+)$/.exec(sql)?.[1] || 0);
      return rows.slice(0, limit);
    },
  };
  const box = {
    auditPage, auditWindow,
    getBase: async () => client,
    auditTable: 'synthetic-audit',
    assertRequestActive: () => {},
    httpError: (statusCode, message) => Object.assign(new Error(message), { statusCode }),
    getIdentityBase: async () => ({}),
    loadAccountsFromTable: async () => new Map([
      ['audit@smail.nju.edu.cn', { accountId: 'ACC-1', username: 'admin-demo', realName: '王泰杰', email: 'audit@smail.nju.edu.cn' }],
    ]),
  };
  vm.createContext(box);
  vm.runInContext(
    `${source.slice(start, end)}\nglobalThis.load = readAuditSnapshot;\nglobalThis.recent = readRecentAudit;`,
    box,
  );
  return { box, calls, load: options => box.load(options), recent: limit => box.recent(limit) };
}

test('audit reads sort on the server and never read the whole table', async () => {
  const f = fixture([
    { 审计ID: 'newer', 时间: '2026-01-02T00:00:00.000Z', 动作: 'event.confirm' },
    { 审计ID: 'older', 时间: '2026-01-01T00:00:00.000Z', 动作: 'identity.login' },
  ]);
  const result = await f.load({ limit: 1 });
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].id, 'newer');
  assert.match(f.calls[0], /ORDER BY `时间` DESC/);
  assert.match(f.calls[0], /LIMIT 4$/);
  assert.doesNotMatch(f.calls[0], /FROM `synthetic-audit` WHERE 1\s*=/);
});

test('a truncated scan is reported instead of pretending the list is empty', async () => {
  const rows = Array.from({ length: 20 }, (_, index) => ({
    审计ID: `id-${index}`, 时间: `2026-01-${String(20 - index).padStart(2, '0')}T00:00:00.000Z`, 动作: 'event.confirm',
  }));
  const f = fixture(rows);
  const result = await f.load({ limit: 5 });
  assert.equal(result.entries.length, 5);
  assert.equal(result.hasMore, true);
});

test('an upstream failure is reported as a service error, never as an empty log', async () => {
  const f = fixture([], { fail: true });
  await assert.rejects(f.load({ limit: 5 }), { statusCode: 503 });
});

test('entries are grouped into boards and filters stay out of the SQL predicate', async () => {
  const f = fixture([
    { 审计ID: 'a', 时间: '2026-01-02T00:00:00.000Z', 动作: 'hours.admit', 操作人: 'u1' },
    { 审计ID: 'b', 时间: '2026-01-01T00:00:00.000Z', 动作: 'materials.approve', 操作人: 'u2' },
  ]);
  const result = await f.load({ limit: 10, board: 'hours' });
  assert.deepEqual(result.entries.map(entry => entry.id), ['a']);
  assert.equal(result.entries[0].board, 'hours');
  assert.doesNotMatch(f.calls[0], /LIKE/);
});

test('failure filter includes upload and mail failures without changing the audit trail', async () => {
  const outcomes = ['success', 'failed', 'failure', 'mail-failed', 'rejected', 'other'];
  const f = fixture(outcomes.map((value, i) => ({
    审计ID: 'a' + i, 时间: '2026-01-02T00:00:00.000Z', 动作: i === 3 ? 'identity.register' : 'media.photo.upload', 结果: value,
  })));
  const results = async options => (await f.load({ limit: 10, ...options })).entries.map(entry => entry.result);
  assert.deepEqual(await results({ result: 'failed' }), ['failed', 'failure', 'mail-failed']);
  assert.deepEqual(await results({ board: 'media', result: 'failed' }), ['failed', 'failure']);
  for (const result of ['success', 'rejected', 'failure', 'mail-failed', 'other']) {
    assert.deepEqual(await results({ result }), [result]);
  }
  assert.deepEqual(await results({}), outcomes);
});

test('the recent audit helper still returns entries for the overview', async () => {
  const f = fixture([{ 审计ID: 'a', 时间: '2026-01-02T00:00:00.000Z', 动作: 'event.confirm' }]);
  const entries = await f.recent(8);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].action, 'event.confirm');
});

test('audit actors are shown by real name with the account kept for cross-checking', async () => {
  const f = fixture([{ 审计ID: 'x', 时间: '2026-01-02T00:00:00.000Z', 动作: 'event.confirm', 操作人: 'audit@smail.nju.edu.cn' }]);
  const result = await f.load({ limit: 10 });
  assert.equal(result.entries[0].actorName, '王泰杰');
  assert.equal(result.entries[0].actorEmail, 'audit@smail.nju.edu.cn');
  const anonymous = fixture([{ 审计ID: 'y', 时间: '2026-01-02T00:00:00.000Z', 动作: 'event.confirm', 操作人: 'ACC-UNKNOWN' }]);
  const second = await anonymous.load({ limit: 10 });
  assert.equal(second.entries[0].actorName, '');
});

// Execute the same bounded SELECTs as the server over disposable audit rows.
function withAuditRows(t, count, { batch = 1, owner = () => 'ACC-1' } = {}) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.exec('CREATE TABLE "synthetic-audit" (_id TEXT PRIMARY KEY, 审计ID TEXT, 时间 TEXT, 操作人 TEXT, 角色 TEXT, 动作 TEXT, 对象 TEXT, 结果 TEXT, IP TEXT, 备注 TEXT)');
  const insert = db.prepare('INSERT INTO "synthetic-audit" (_id, 审计ID, 时间, 操作人, 动作) VALUES (?, ?, ?, ?, ?)');
  for (let i = 0; i < count; i++) {
    insert.run('row-' + (9900 - i), 'audit-' + i, new Date(Date.UTC(2026, 10, 1) - Math.floor(i / batch) * 1000).toISOString(), owner(i), 'event.confirm');
  }
  return fixture([], { query: sql => db.prepare(sql).all() });
}

test('the time/id cursor returns an entire tied group once, even over several pages', async t => {
  const f = withAuditRows(t, 231, { batch: 231 });
  const ids = [];
  let cursor;
  for (let i = 0; i < 5; i++) {
    const page = await f.load({ limit: 50, ...cursor });
    ids.push(...page.entries.map(item => item.id));
    assert.equal(page.hasMore, i < 4);
    cursor = page.nextCursor;
  }
  assert.equal(cursor, null);
  assert.deepEqual(ids, Array.from({ length: 231 }, (_, i) => 'audit-' + i));
  assert.match(f.calls[0], /ORDER BY `时间` DESC, `_id` DESC LIMIT 200$/);
  const legacy = await f.load({ before: '2026-11-01T00:00:00.000Z' });
  assert.equal(legacy.entries.length, 0);
});

test('filtered empty scans still advance and include the lookahead row on the next page', async t => {
  const f = withAuditRows(t, 410, { owner: i => i < 398 ? 'someone-else' : 'ACC-1' });
  let cursor;
  for (let i = 0; i < 2; i++) {
    const page = await f.load({ actor: '王泰杰', ...cursor });
    assert.equal(page.entries.length, 0);
    assert.equal(page.hasMore, true);
    assert.ok(page.nextCursor.before);
    assert.notDeepEqual(page.nextCursor, cursor);
    cursor = page.nextCursor;
  }
  const last = await f.load({ actor: '王泰杰', ...cursor });
  assert.equal(last.entries[0].id, 'audit-398');
  assert.equal(last.entries.length, 12);
  assert.equal(last.hasMore, false);
  assert.equal(f.calls.length, 3);
  assert.ok(f.calls.every(sql => !sql.includes('王泰杰')));
});

test('audit actor aliases match exact names, logins, account ids and case-insensitive emails', async t => {
  const f = withAuditRows(t, 3, { owner: i => ['ACC-1', 'audit@smail.nju.edu.cn', 'different'][i] });
  for (const actor of ['王泰杰', 'ADMIN-DEMO', 'ACC-1', ' Audit@smail.NJU.edu.cn ']) {
    const page = await f.load({ actor });
    assert.deepEqual(page.entries.map(entry => entry.id), ['audit-0', 'audit-1']);
    assert.ok(!f.calls.at(-1).includes(actor));
  }
  assert.equal((await f.load({ actor: 'ACC' })).entries.length, 0);
});

test('an invalid page position fails before requesting any audit rows', async () => {
  const f = fixture([]);
  await assert.rejects(f.load({ beforeId: 'row-3' }), { statusCode: 400 });
  await assert.rejects(f.load({ before: '2026-11-01', beforeId: 'incomplete row' }), { statusCode: 400 });
  await assert.rejects(f.load({ before: 'not a date' }), { statusCode: 400 });
  assert.equal(f.calls.length, 0);
});
