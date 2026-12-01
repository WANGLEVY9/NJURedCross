import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pruneStaleBundles, BUNDLE_DRAFT_GRACE_MS, BUNDLE_REVISION_GRACE_MS } from '../lib/reimbursements/bundle-gc.js';
import { createMaterialCodec } from '../lib/reimbursements/material-codec.js';
import { createReimbursementState } from '../lib/reimbursements/state.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const material = bytes => ({ $material: { sha256: sha(bytes), size: bytes.length,
  path: `/报销材料/对象/${sha(bytes).slice(0, 2)}/${sha(bytes)}.bin` } });
const HOUR = 60 * 60 * 1000;
const NOW = Date.parse('2026-12-01T12:00:00.000Z');
const at = ms => new Date(NOW - ms).toISOString();

const emptyDocument = (bundles, requests = []) => ({ format: 1, storedBytes: 0, maps: { bundles, requests, receipts: [],
  activities: [], summaries: [], claims: [], summaryReceipts: [], packetSets: [], paymentReceipts: [], notificationJobs: [] } });

/** 走 codec 恢复出来的状态里，bytes 是懒加载 getter；回收必须不触发下载。 */
function stateWith(bundles, requests = []) {
  const codec = createMaterialCodec({ async read() { throw new Error('回收不应下载材料'); } });
  const state = createReimbursementState();
  codec.restore(state, emptyDocument(bundles, requests));
  return state;
}

test('没人引用的旧材料包被回收，容量计数按实际体积扣回', () => {
  const kept = Buffer.from('invoice-kept'), dropped = Buffer.from('invoice-dropped');
  const merged = Buffer.from('merged-page');
  const state = stateWith([
    ['bound', { id: 'bound', owner: 'ACC-1', createdAt: at(30 * 24 * HOUR),
      files: [{ name: 'a', bytes: material(kept) }], merged: material(merged) }],
    ['dropped', { id: 'dropped', owner: 'ACC-1', createdAt: at(30 * 24 * HOUR),
      files: [{ name: 'b', bytes: material(dropped) }], merged: material(merged) }],
  ], [['req-1', { id: 'req-1', code: 'BX-1', bundleId: 'bound', history: [] }]]);
  state.storedBytes = kept.length + merged.length + dropped.length + merged.length;

  const removed = pruneStaleBundles(state, { now: NOW });

  assert.deepEqual(removed, ['dropped']);
  assert.ok(state.bundles.has('bound'));
  assert.equal(state.storedBytes, kept.length + merged.length, '容量计数应当只扣掉被回收的那一份');
});

test('历史版本的包仍被审核引用，不能被回收', () => {
  const bytes = Buffer.from('old-revision');
  const state = stateWith([
    ['current', { id: 'current', createdAt: at(10 * 24 * HOUR), files: [{ name: 'n', bytes: material(bytes) }] }],
    ['previous', { id: 'previous', createdAt: at(10 * 24 * HOUR), files: [{ name: 'p', bytes: material(bytes) }] }],
  ], [['req-1', { id: 'req-1', bundleId: 'current',
    history: [{ action: 'submit', bundleId: 'previous' }, { action: 'resubmit', bundleId: 'current' }] }]]);

  assert.deepEqual(pruneStaleBundles(state, { now: NOW }), []);
  assert.equal(state.bundles.size, 2);
});

test('补充材料包给 30 分钟宽限，普通草稿给 24 小时', () => {
  const bytes = Buffer.from('retry');
  const state = stateWith([
    ['fresh-retry', { id: 'fresh-retry', createdAt: at(5 * 60 * 1000), retainedFrom: { requestId: 'req-1', revision: 2 },
      files: [{ name: 'r', bytes: material(bytes) }] }],
    ['stale-retry', { id: 'stale-retry', createdAt: at(BUNDLE_REVISION_GRACE_MS + 60 * 1000), retainedFrom: { requestId: 'req-1', revision: 2 },
      files: [{ name: 'r', bytes: material(bytes) }] }],
    ['fresh-draft', { id: 'fresh-draft', createdAt: at(HOUR), files: [{ name: 'd', bytes: material(bytes) }] }],
    ['stale-draft', { id: 'stale-draft', createdAt: at(BUNDLE_DRAFT_GRACE_MS + HOUR), files: [{ name: 'd', bytes: material(bytes) }] }],
  ], [['req-1', { id: 'req-1', status: 'returned', bundleId: 'other', history: [] }]]);

  assert.deepEqual(pruneStaleBundles(state, { now: NOW }).sort(), ['stale-draft', 'stale-retry']);
  // 用户正在重试的那一份一定要留着，否则他要从头重传材料。
  assert.ok(state.bundles.has('fresh-retry'));
  assert.ok(state.bundles.has('fresh-draft'));
});

test('创建时间不可解析的包不回收，避免误删正在上传的材料', () => {
  const state = stateWith([['unknown', { id: 'unknown', createdAt: '', files: [] }]]);
  assert.deepEqual(pruneStaleBundles(state, { now: NOW }), []);
  assert.ok(state.bundles.has('unknown'));
});
