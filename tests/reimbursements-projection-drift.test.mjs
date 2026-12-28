import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { reimbursementTableFixture } from './helpers/reimbursement-table-fixture.js';
import { checksum } from '../lib/reimbursements/material-codec.js';

const owner = { id: 'synthetic-owner', studentId: 'SYNTHETIC', email: 'synthetic@example.invalid' };
const final = { id: 'synthetic-final', financePermissions: ['final', 'view', 'payment'] };
const activity = { id: 'synthetic-event', name: '合成活动', date: '2026-10-20', location: '合成地点',
  participantCount: 1, description: '合成用途', unitName: '合成单位', fundAccount: 'SYNTHETIC' };
const REQUEST_KEYS = ['平台申请ID', '平台版本', '平台状态', '活动名称', '备注', '报销条目', '报销金额', '姓名', '学号', '邮箱',
  '银行卡号', '活动时间', '初审时间', '初审人', '初审问题反馈', '复审时间', '复审人', '复审问题反馈', '已打款', '打款时间',
  '打款人', '实际报销金额', '原件引用', '合并件引用'];
const date = (value) => String(value || '').slice(0, 10);
const comparable = (row, keys) => Object.fromEntries(keys.map((key) => [key, key.endsWith('时间') ? date(row[key])
  : key === '已打款' ? row[key] === true : typeof row[key] === 'number' ? row[key] : row[key] || '']));

async function claim(f, service, amount = '15.00') {
  const pdf = await PDFDocument.create(); pdf.addPage([300, 200]);
  const bytes = Buffer.from(await pdf.save());
  const { bundle } = await service.preprocess(owner, [{ name: 'synthetic.pdf', bytes, kind: 'invoice', expenseItemId: 'item' }]);
  const input = { name: '合成申请人', purpose: '合成事由', amount, bankAccount: '0000000000000000', bundleId: bundle.id,
    idempotencyKey: bundle.id, activityId: activity.id, expenseItems: [{ id: 'item', label: '合成条目', amount }] };
  return { ...(await service.submit(owner, input)), input };
}

/** 财务同事会直接在「财务审核表」里改「活动名称」「报销条目」这类展示列。
 * 改过的行摘要必然对不上，但事务是权威、这张表只是副本，不该让提交失败。 */
test('财务改过展示列后，下一次写入按事务重写该行并照常提交', async () => {
  const f = reimbursementTableFixture(); let service = f.makeService();
  await service.summaries.saveActivity(final, activity);
  const first = await claim(f, service);
  const row = f.rows.get(f.tables.requests).find((item) => item['平台申请ID'] === first.request.id);
  row['活动名称'] = '财务手动改的名字';
  row['报销条目'] = '打车，南大仙林-南大鼓楼';
  // 重启后重放会把这几行标记为待投影：任何一次写入都会重新投影它们。
  service = f.makeService();
  const second = await claim(f, service, '8.80');
  assert.equal(second.request.status, 'pending');
  assert.equal(row['活动名称'], '合成活动', '展示列必须被事务里的活动名覆盖回来');
  assert.equal(row['报销条目'], '合成条目');
  assert.equal(row['平台投影摘要'], checksum(JSON.stringify(comparable(row, REQUEST_KEYS))));
  assert.equal(f.rows.get(f.tables.requests).length, 2, '不得因为摘要不符而新增重复行');
});

test('没有净变动的重复提交也要修好展示行，而不是报「展示数据与记录不一致」', async () => {
  const f = reimbursementTableFixture(); let service = f.makeService();
  await service.summaries.saveActivity(final, activity);
  const { input, request } = await claim(f, service);
  const row = f.rows.get(f.tables.requests).find((item) => item['平台申请ID'] === request.id);
  row['活动名称'] = '财务手动改的名字';
  service = f.makeService();
  const again = await service.submit(owner, input);
  assert.equal(again.duplicate, true);
  assert.equal(row['活动名称'], '合成活动');
});

/** 投影只是财务看的副本，事务已经落库并留了回执。读表抖动或写入失败必须记下重试，
 * 不能把用户已经完成的提交改成 5xx——那会诱导用户重复提交。 */
test('投影写入失败不改变提交结果，且下一次写入会把漏掉的展示行补上', async () => {
  const f = reimbursementTableFixture(); let service = f.makeService();
  await service.summaries.saveActivity(final, activity);
  f.state.beforeTable = f.tables.requests;
  const first = await claim(f, service);
  assert.equal(first.request.status, 'pending');
  assert.equal(f.rows.get(f.tables.requests).length, 0, '投影失败时那张表确实还没写进去');
  assert.equal(f.state.pending, null, '不得留下会卡住后续写入的投影栅栏');

  f.state.beforeTable = null;
  const second = await claim(f, service, '8.80');
  assert.equal(second.request.status, 'pending');
  const ids = f.rows.get(f.tables.requests).map((row) => row['平台申请ID']);
  assert.deepEqual(ids.sort(), [first.request.id, second.request.id].sort(), '漏掉的行要在下一次写入时补上');
});
