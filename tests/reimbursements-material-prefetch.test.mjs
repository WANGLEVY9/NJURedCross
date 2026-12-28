import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { prefetchMaterials } from '../lib/reimbursements/table-service.js';
import { createMaterialCodec, checksum } from '../lib/reimbursements/material-codec.js';
import { createReimbursementState } from '../lib/reimbursements/state.js';
import { createReimbursementBox } from '../lib/reimbursements/box-storage.js';
import { apiFailure } from '../lib/http/errors.js';
import { withRequestBudget } from '../lib/http/request-budget.js';

const sha = value => createHash('sha256').update(value).digest('hex');
const material = bytes => ({ $material: { sha256: sha(bytes), size: bytes.length,
  path: `/报销材料/对象/${sha(bytes).slice(0, 2)}/${sha(bytes)}.bin` } });

/**
 * 材料字节是懒加载的：第一次读 `bytes` 抛 `reimbursement_material_needed`，外层补一份
 * 材料后整轮业务重跑。补充提交要读五份材料就是六轮（每轮重做合并页、Word 包与全部
 * 校验），跨境链路上这几轮会吃满请求预算，最后一轮常在写表前被中断。预取把整包材料
 * 一次拉齐，业务逻辑只跑一轮。
 */
test('预取把整包材料一次拉齐，业务逻辑不需要再重跑', async () => {
  const buffers = [Buffer.from('invoice'), Buffer.from('waybill'), Buffer.from('payment')];
  const merged = Buffer.from('merged');
  const reads = [];
  const files = { async read(ref) { reads.push(ref.sha256);
    return Buffer.from(buffers.find(bytes => sha(bytes) === ref.sha256) || merged); } };
  const codec = createMaterialCodec(files);
  const state = createReimbursementState();
  codec.restore(state, { format: 1, storedBytes: 0, maps: { bundles: [['bundle-one', { id: 'bundle-one',
    files: buffers.map(bytes => ({ name: 'file', bytes: material(bytes) })), merged: material(merged) }]],
    requests: [], receipts: [], activities: [], summaries: [], claims: [], summaryReceipts: [], packetSets: [],
    paymentReceipts: [], notificationJobs: [] } });

  // 懒加载的引用此时还没有字节：任何一次读取都会抛 material_needed。
  const bundle = state.bundles.get('bundle-one');
  assert.throws(() => bundle.files[0].bytes, { code: 'reimbursement_material_needed' });

  await prefetchMaterials(codec, state, 'bundle-one');
  assert.equal(reads.length, 4, '三份原件加合并件都应当补回');
  assert.equal(bundle.files[0].bytes.toString(), 'invoice');
  assert.equal(bundle.merged.toString(), 'merged');
  // 预取对空 bundle / 不存在的 bundle 必须是空操作，不能因此让写入失败。
  await prefetchMaterials(codec, state, '');
  await prefetchMaterials(codec, state, 'missing-bundle');
});

test('云盘上传被请求预算中断时不改写成保存失败', async () => {
  const bytes = Buffer.from('synthetic'), digest = checksum(bytes);
  const box = createReimbursementBox({ token: 'synthetic-not-a-real-token', server: 'https://synthetic.box.invalid',
    fetch: async () => { throw new Error('synthetic network failure'); } });
  // 预算已到期：这次上传是被我们主动放弃的，不能报成「云盘保存失败」（那会诱导重复提交）。
  await withRequestBudget(async () => {
    await new Promise(resolve => setTimeout(resolve, 20));
    await assert.rejects(box.put({ sha256: digest, bytes }), { code: 'external_request_timeout', statusCode: 503 });
  }, { timeoutMs: 5 }).catch(error => { if (error?.code !== 'external_request_timeout') throw error; });
  const failure = apiFailure(Object.assign(new Error('材料上传等待超时'), { statusCode: 503, code: 'external_request_timeout' }), { method: 'POST' });
  assert.equal(failure.status, 503);
  assert.equal(failure.payload.code, 'external_request_timeout');
  assert.match(failure.payload.message, /请勿直接重复提交/);
});

test('报销存储类失败给出可执行的提示而不是统一兜底', () => {
  const cases = {
    reimbursement_box_save_failed: /材料上传到云盘失败；本次提交没有写入记录/,
    reimbursement_box_read_failed: /读取已存材料失败；本次提交没有写入记录/,
    reimbursement_journal_conflict: /正在被其他操作更新/,
    reimbursement_projection_pending: /提交已记录，但财务展示表还没更新确认/,
    reimbursement_commit_unconfirmed: /请先核对「我的报销申请」/,
    paged_read_unavailable: /数据读取失败，本次操作没有执行/,
    incomplete_operational_data: /数据读取不完整/,
  };
  for (const [code, pattern] of Object.entries(cases)) {
    const failure = apiFailure(Object.assign(new Error('内部细节不应回显'), { statusCode: 503, code }), { method: 'POST' });
    assert.equal(failure.payload.code, code);
    assert.match(failure.payload.message, pattern, code);
    assert.doesNotMatch(failure.payload.message, /内部细节/, code);
    // 只读请求没有写入可核对，仍走读语义。
    const read = apiFailure(Object.assign(new Error('内部细节'), { statusCode: 503, code }), { method: 'GET' });
    assert.equal(read.payload.message, '服务暂时不可用，请稍后重试。');
  }
});
