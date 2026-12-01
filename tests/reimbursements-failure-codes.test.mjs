import test from 'node:test';
import assert from 'node:assert/strict';
import { createTableReimbursementService } from '../lib/reimbursements/table-service.js';
import { emptyDocument } from '../lib/reimbursements/material-codec.js';
import { apiFailure } from '../lib/http/errors.js';

const document = () => ({ ...emptyDocument(), maps: { bundles: [], requests: [], receipts: [], activities: [],
  summaries: [], claims: [], summaryReceipts: [], packetSets: [], paymentReceipts: [], notificationJobs: [] } });

function serviceWith({ activityProvider }) {
  let current = document();
  const store = { assertWritable() {}, async prepareWrite() { return { document: current, version: 1, digest: 'x' }; },
    async load() { return current; }, async commit(next) { current = next; } };
  const files = { configured: true, assertConfigured() {}, async read() { throw new Error('unused'); },
    async put({ sha256, bytes }) { return { sha256, size: bytes.length, path: `/对象/${sha256}.bin` }; } };
  return { service: createTableReimbursementService({ store, files, activityProvider }), current: () => current };
}

/**
 * 活动目录是提交链路上唯一「读别处数据」的步骤。它以前失败时抛的是没有 code 的
 * 503，前端只能显示「服务暂时不可用」——用户既不知道能不能重试，也不知道该不该
 * 改材料。这里断言它现在会给出可执行的错误码与文案。
 */
test('活动目录读取失败给出可执行错误码，而不是统一兜底', async () => {
  const { service } = serviceWith({ activityProvider: async () => { throw new Error('upstream 表读取超时'); } });
  await assert.rejects(service.submit({ id: 'ACC-1' }, { bundleId: 'b' }, 'req-1'),
    error => error.code === 'reimbursement_catalogue_unavailable' && error.statusCode === 503);
  const failure = apiFailure(Object.assign(new Error('upstream 表读取超时'), { statusCode: 503,
    code: 'reimbursement_catalogue_unavailable' }), { method: 'POST' });
  assert.match(failure.payload.message, /活动目录读取失败；本次提交没有写入记录/);
  assert.doesNotMatch(failure.payload.message, /upstream/, '不得回显上游原始错误');
});

test('目录返回截断结果时单独给出 incomplete 码', async () => {
  const rows = [];
  rows.readMeta = { truncated: true };
  const { service } = serviceWith({ activityProvider: async () => rows });
  await assert.rejects(service.submit({ id: 'ACC-1' }, { bundleId: 'b' }, 'req-1'),
    error => error.code === 'reimbursement_catalogue_incomplete');
});

test('目录已带 code 的失败原样透出，不被再次包装', async () => {
  const failure = Object.assign(new Error('报销记录表尚未配置'), { statusCode: 503, code: 'reimbursement_table_not_configured' });
  const { service } = serviceWith({ activityProvider: async () => { throw failure; } });
  await assert.rejects(service.submit({ id: 'ACC-1' }, { bundleId: 'b' }, 'req-1'),
    error => error.code === 'reimbursement_table_not_configured');
});

test('未分类异常兜底成「结果待确认」，不断言没有写入', () => {
  const failure = apiFailure(Object.assign(new Error('提交处理异常'), { statusCode: 503, code: 'reimbursement_processing_failed' }),
    { method: 'POST' });
  assert.match(failure.payload.message, /结果待确认；请先核对「我的报销申请」/);
  assert.doesNotMatch(failure.payload.message, /本次提交没有写入记录/);
  // 只读请求不适用写入语义。
  assert.equal(apiFailure(Object.assign(new Error('x'), { statusCode: 503, code: 'reimbursement_processing_failed' }),
    { method: 'GET' }).payload.message, '服务暂时不可用，请稍后重试。');
});
