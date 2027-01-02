import assert from 'node:assert/strict';
import test from 'node:test';
import * as native from '../../../public/app/console/audit-pagination.js';
import { auditLogQuery, auditNavigation } from '../src/audit-pagination.js';

const before = '2026-12-01T00:00:00.000Z';
const search = { range: 'all', actor: ' 合成成员 ', board: 'hours', result: 'success', history: [] };

test('both consoles share the audit query and navigation functions', () => {
  assert.equal(auditLogQuery, native.auditLogQuery);
  assert.equal(auditNavigation, native.auditNavigation);
  const query = new URLSearchParams(auditLogQuery(search));
  assert.deepEqual(Object.fromEntries(query), { limit: '50', actor: '合成成员', board: 'hours', result: 'success' });
  const week = new URLSearchParams(auditLogQuery({ ...search, range: '7' }, Date.parse('2026-12-08T00:00:00Z')));
  assert.equal(week.get('after'), before);
});

test('empty filtered batches advance, ties do not repeat, and newer goes back one page', () => {
  const first = auditNavigation({ hasMore: true, nextCursor: { before, beforeId: 'r3' }, scanned: 199 }, []);
  assert.equal(first.previous, null);
  assert.match(first.emptyHint, /更早/);
  const second = auditNavigation({ hasMore: true, nextCursor: { before, beforeId: 'r2' } }, first.next);
  const query = new URLSearchParams(auditLogQuery({ ...search, history: second.next }));
  assert.equal(query.get('beforeId'), 'r2');
  assert.equal(query.get('before'), before);
  const third = auditNavigation({ hasMore: false }, second.next);
  assert.equal(third.page, 3);
  assert.equal(third.next, null);
  assert.deepEqual(third.previous, first.next);
  assert.equal(auditNavigation({ hasMore: true, nextCursor: { before, beforeId: 'r3' } }, second.next).next, null);
});

test('timestamp-only responses cannot send an empty page back to the beginning', () => {
  const history = auditNavigation({ hasMore: true, entries: [{ at: before }] }, []).next;
  assert.deepEqual(history, [{ before }]);
  assert.equal(auditNavigation({ hasMore: true, entries: [] }, history).next, null);
  assert.equal(auditNavigation({ hasMore: true, entries: [{ at: before }] }, history).next, null);
});
