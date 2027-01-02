import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCompleteRows } from '../lib/events/safety.js';
import { applicationSummary as materialApplicationSummary, flowsByApplication } from '../lib/materials/service.js';
import { materialLinkedIds } from '../lib/materials/public-portal.js';
import { applicationActions, returnProgress } from '../public/app/console/materials-model.js';
import { serverFunctions } from './helpers/server-functions.mjs';

function overview(applications, flows) {
  const requested = [];
  const tables = { applications, 物资流水表: flows };
  const { getMaterialsOverview } = serverFunctions([
    'getMaterialsOverview', 'applicationSummary', 'toFiniteNumber', 'readMeta',
  ], {
    applications, materialsTable: 'applications', inventoryTable: 'inventory',
    assertCompleteRows, materialApplicationSummary, flowsByApplication, materialLinkedIds,
    dailySeries: () => ({}), daysLate: () => 0, today: () => '2027-01-02',
    listAllRows: async (_client, table) => { requested.push(table); return tables[table] || []; },
  });
  return { load: (options) => getMaterialsOverview({}, options), requested };
}
const loan = { _id: 'loan', 姓名: '合成借用人', 学号: 'internal-only', 联系电话: 'internal-only',
  借出审批: '审批通过', 审批方式: '自动通过', 状态: '已借出', 借用件数: 8, 可借用物资: [{ row_id: 'item' }],
  拟归还日期: '2027-01-01', 实际借用日期: '2026-12-30' };
const checkout = { _id: 'out', 申请单ID: loan._id, 操作类型: '出库', 资产编码: 'NJU-RC-item', 数量: 8 };
const back = { ...checkout, _id: 'back', 操作类型: '归还', 数量: 3, 损耗数量: 1 };

test('production overview enables a verified partial return from the real loan history', async () => {
  const f = overview([loan], [{ ...checkout, 归档状态: '已归档' }, back, { ...checkout, 申请单ID: 'other' }]);
  const snapshot = await f.load();
  const [row] = snapshot.applications;
  assert.equal(applicationActions(row).canReturn, true);
  assert.equal(row.requestedAssetCode, checkout.资产编码);
  assert.equal(row.assetCode, checkout.资产编码);
  assert.equal(row.approvalMode, 'automatic');
  assert.equal(row.returnProgress, 'partial');
  assert.equal(row.needsVerification, false);
  assert.equal(row.overdueDays, 1);
  assert.equal(row.outstandingQuantity, 4);
  assert.deepEqual(returnProgress(row), { borrowed: 8, returned: 3, loss: 1, outstanding: 4 });
  assert.equal(snapshot.stats.borrowedCount, 1);
  assert.equal(snapshot.stats.flowCount, 2);
  assert.equal(JSON.stringify(snapshot).includes('internal-only'), false);
  assert.equal(f.requested.filter(table => table === '物资流水表').length, 1);
});

test('settled or ambiguous history cannot expose the register-return action', async () => {
  for (const [history, expected] of [
    [[checkout, { ...back, 数量: 7 }], 'completed'],
    [[checkout, { ...checkout, _id: 'second' }], 'unverified'],
    [[checkout, { ...back, 资产编码: 'NJU-RC-other' }], 'unverified'],
    [[], 'unverified'],
  ]) {
    const snapshot = await overview([loan], history).load();
    const [row] = snapshot.applications;
    assert.equal(applicationActions(row).canReturn, false);
    assert.equal(row.returnProgress, expected);
    if (expected === 'completed') {
      assert.equal(row.returned, true);
      assert.equal(snapshot.stats.borrowedCount, 0);
      assert.equal(snapshot.stats.overdueCount, 0);
    }
  }
});

test('missing or ambiguous requested assets block checkout, but a verified return remains possible', async () => {
  for (const links of [[], ['one', 'two']]) {
    const row = { ...loan, 状态: '开始', 实际借用日期: '', 可借用物资: links };
    const [waiting] = (await overview([row], []).load()).applications;
    assert.equal(applicationActions(waiting).canCheckout, false);
    assert.equal(applicationActions(waiting).needsCheckoutVerification, true);
    const [borrowed] = (await overview([{ ...loan, 可借用物资: links }], [checkout]).load()).applications;
    assert.equal(applicationActions(borrowed).canReturn, true);
    assert.equal(applicationActions(borrowed).needsCheckoutVerification, false);
  }
  const [ok] = (await overview([{ ...loan, 状态: '开始', 实际借用日期: '' }], []).load()).applications;
  assert.equal(applicationActions(ok).canCheckout, true);
});

test('return losses remain in the exception queue even before the application label is synchronized', async () => {
  const snapshot = await overview([loan], [checkout, back]).load();
  assert.deepEqual([...snapshot.abnormalReturns].map(row => row.id), [loan._id]);
});

test('a missing application link never invents a requested code or requires a ledger read for reminders', async () => {
  const f = overview([{ ...loan, 可借用物资: [] }], [checkout]);
  const [item] = (await f.load({ notificationsOnly: true })).applications;
  assert.equal(item.requestedAssetCode, null);
  assert.equal(item.needsVerification, true);
  assert.equal(applicationActions(item).canReturn, false);
  assert.equal(f.requested.includes('物资流水表'), false);
});
