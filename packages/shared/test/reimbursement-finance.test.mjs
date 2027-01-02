/**
 * The finance/summary/ledger forwards must be the native modules. Row identity,
 * evidence verdicts and the export column list are decisions the server also
 * makes; a drifted copy would let the console settle a claim the ledger exports
 * differently.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as nativeContract from '../../../public/app/shared/reimbursement-finance-contract.js';
import * as nativeGroups from '../../../public/app/shared/reimbursement-groups.js';
import * as nativeChecks from '../../../public/app/shared/reimbursement-cross-checks.js';
import * as nativeInvoice from '../../../public/app/shared/invoice-checks.js';
import * as nativeColumns from '../../../public/app/shared/reimbursement-ledger-fields.js';
import * as nativeForm from '../../../public/app/shared/reimbursement-form.js';
import * as contract from '../src/reimbursement-finance-contract.js';
import * as groups from '../src/reimbursement-groups.js';
import * as checks from '../src/reimbursement-cross-checks.js';
import * as invoice from '../src/invoice-checks.js';
import * as columns from '../src/reimbursement-ledger-fields.js';
import * as form from '../src/reimbursement-form.js';

test('every finance forward exposes the native surface', () => {
  const pairs = [[contract, nativeContract], [groups, nativeGroups], [checks, nativeChecks],
    [invoice, nativeInvoice], [columns, nativeColumns], [form, nativeForm]];
  for (const [forwarded, native] of pairs) {
    assert.deepEqual(Object.keys(forwarded).sort(), Object.keys(native).sort());
    for (const key of Object.keys(native)) assert.equal(forwarded[key], native[key], key);
  }
});

test('the finance tabs are the four workspace views, in order', () => {
  assert.deepEqual(contract.FINANCE_TABS.map((tab) => tab.value), ['items', 'activities', 'payments', 'records']);
  assert.deepEqual(contract.FINANCE_TABS.map((tab) => tab.label), ['全部条目', '活动终审', '待打款', '报销单记录']);
});

test('row keys survive a revision bump; selections carry the concurrency pair', () => {
  const row = { requestId: 'r1', itemId: 'i1', revision: 2, stateVersion: 7, label: '耗材' };
  assert.equal(contract.financeRowKey(row), contract.financeRowKey({ ...row, revision: 3, stateVersion: 9 }));
  assert.notEqual(contract.financeRowKey(row), contract.financeRowKey({ ...row, itemId: 'i2' }));
  assert.deepEqual(contract.financeSelection(row), { requestId: 'r1', itemId: 'i1', revision: 2, stateVersion: 7 });
});

test('originals associate by expense id, never by filename', () => {
  const item = {
    amountCents: 30000,
    expenseItems: [{ id: 'i1', category: '物资采买', label: '耗材', amountCents: 12850 }],
    bundle: {
      originalUrls: [
        { kind: 'supporting', materialType: '付款截图', name: 'a.png', expenseItemId: 'i1' },
        { kind: 'invoice', name: 'scan.pdf', expenseItemId: 'i1' },
        { kind: 'supporting', materialType: '其他', name: 'common.png' },
        { kind: 'invoice', name: 'orphan.pdf', expenseItemId: 'gone' },
      ],
    },
  };
  const result = groups.reimbursementMaterialGroups(item);
  assert.deepEqual(result.map((group) => group.kind), ['expense', 'common', 'unassigned']);
  // Invoices sort ahead of supporting evidence regardless of upload order.
  assert.deepEqual(result[0].files.map((file) => file.name), ['scan.pdf', 'a.png']);
  assert.deepEqual(result[0].files.map((file) => file.index), [1, 0]);
  assert.equal(result[1].label, '整份申请材料');
  assert.equal(result[2].label, '关联信息待核查');
  assert.equal(groups.isOrderPayment({ kind: 'supporting', materialType: '共用付款账单' }), true);
  assert.equal(groups.isOrderPayment({ kind: 'supporting', materialType: '其他' }), false);
  assert.equal(groups.isOrderPayment({ kind: 'invoice', materialType: '付款截图' }), false);
});

test('empty common and unassigned groups are omitted', () => {
  const result = groups.reimbursementMaterialGroups({ expenseItems: [{ id: 'i1', label: '耗材' }], bundle: { originalUrls: [] } });
  assert.deepEqual(result.map((group) => group.kind), ['expense']);
});

test('evidence amounts parse plain yuan text only', () => {
  assert.equal(checks.evidenceAmountCents('128.50'), 12850);
  assert.equal(checks.evidenceAmountCents('128.5'), 12850);
  assert.equal(checks.evidenceAmountCents('0'), 0);
  for (const value of ['', null, undefined, '01', '12.345', '¥128.50', '1,285.00', '-5']) {
    assert.equal(checks.evidenceAmountCents(value), null, String(value));
  }
});

const claim = (overrides = {}) => ({
  amountCents: 12850,
  materialRulesVersion: 1,
  expenseItems: [{ id: 'i1', category: '物资采买', label: '耗材', amountCents: 12850 }],
  ...overrides,
});
const evidenceBundle = {
  sources: [{ kind: 'invoice', startPage: 1, endPage: 1 }, { kind: 'supporting', startPage: 2, endPage: 2 }, { kind: 'supporting', startPage: 3, endPage: 3 }],
  originalUrls: [
    { kind: 'invoice', name: 'scan.pdf', originalName: 'scan.pdf', expenseItemId: 'i1' },
    { kind: 'supporting', materialType: '订单截图', name: 'order.png', expenseItemId: 'i1' },
    { kind: 'supporting', materialType: '付款截图', name: 'pay.png', expenseItemId: 'i1' },
  ],
};
const extracted = (value) => ({ state: 'extracted', value });
const pageAnalysis = (page, fields) => ({
  page,
  invoice: { fields: { invoiceNumber: extracted(fields.number ?? 'NO-1'), totalAmount: extracted(fields.amount ?? '128.50') } },
  supporting: { productName: extracted(fields.product ?? '耗材'), paidAmount: extracted(fields.paid ?? '128.50') },
});

test('a complete, agreeing claim matches on the lower of invoice and payment', () => {
  const [group] = checks.reimbursementCrossChecks(claim(), evidenceBundle, [pageAnalysis(1, {}), pageAnalysis(2, {}), pageAnalysis(3, {})]);
  assert.equal(group.amount.state, 'matched');
  assert.equal(group.name.state, 'matched');
  assert.equal(group.invoiceCents, 12850);
  assert.equal(group.paymentCents, 12850);
  assert.equal(group.referenceCents, 12850);
  assert.equal(group.amountScope, 'item');
  assert.equal(group.evidence.length, 3);
  assert.equal(group.evidence.every((entry) => entry.complete), true);
});

test('a duplicated invoice number blocks the amount; a missing order page only blocks the name', () => {
  const duplicate = checks.reimbursementCrossChecks(
    claim({ amountCents: 25700, expenseItems: [
      { id: 'i1', category: '物资采买', label: '耗材', amountCents: 12850 },
      { id: 'i2', category: '物资采买', label: '耗材', amountCents: 12850 },
    ] }),
    {
      sources: [...evidenceBundle.sources, { kind: 'invoice', startPage: 4, endPage: 4 }],
      originalUrls: [...evidenceBundle.originalUrls, { kind: 'invoice', name: 'scan2.pdf', expenseItemId: 'i2' }],
    },
    [pageAnalysis(1, {}), pageAnalysis(2, {}), pageAnalysis(3, {}), pageAnalysis(4, {})],
  );
  assert.equal(duplicate[0].amount.state, 'different');
  assert.match(duplicate[0].amount.message, /发票号码重复/);

  // A missing order page degrades the name check only; invoice and payment still agree.
  const partial = checks.reimbursementCrossChecks(claim(), evidenceBundle, [pageAnalysis(1, {}), pageAnalysis(3, {})]);
  assert.equal(partial[0].amount.state, 'matched');
  assert.equal(partial[0].name.state, 'unknown');
  assert.equal(partial[0].name.message, '订单物资名尚未可靠识别或缺少关联订单截图');
  assert.equal(partial[0].evidence[1].complete, false);
});

test('the request total must equal the sum of its lines', () => {
  const [group] = checks.reimbursementCrossChecks(claim({ amountCents: 999 }), evidenceBundle,
    [pageAnalysis(1, {}), pageAnalysis(2, {}), pageAnalysis(3, {})]);
  assert.equal(group.amount.state, 'different');
  assert.equal(group.amount.message, '申请总额与支出明细合计不一致');
  assert.deepEqual(checks.reimbursementCrossChecks({ expenseItems: [] }, evidenceBundle, []), []);
});

test('one confirmed order across several lines is scoped to the order, not the line', () => {
  const request = claim({
    amountCents: 25700, singleOrderConfirmed: true,
    expenseItems: [
      { id: 'i1', category: '物资采买', label: '耗材', amountCents: 12850 },
      { id: 'i2', category: '物资采买', label: '器材', amountCents: 12850 },
    ],
  });
  const bundle = {
    sources: evidenceBundle.sources,
    originalUrls: [
      ...evidenceBundle.originalUrls,
      { kind: 'supporting', materialType: '订单截图', name: 'order2.png', expenseItemId: 'i2' },
    ],
  };
  const analyses = [pageAnalysis(1, { amount: '257.00' }), pageAnalysis(2, {}), pageAnalysis(3, { paid: '257.00' })];
  const result = checks.reimbursementCrossChecks(request, bundle, analyses);
  assert.equal(result[0].amountScope, 'order');
  assert.equal(result[0].amount.state, 'matched');
  assert.match(result[0].amount.message, /分摊金额需人工确认/);
});

test('the invoice queue runs serially and reports one progress line', async () => {
  const calls = [];
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const checksQueue = invoice.createInvoiceChecks(async (id, page) => {
    calls.push([id, page]);
    await gate;
    return { analysis: { page, materialKind: 'invoice', buyer: { state: 'matched' }, seal: { state: 'candidate' } } };
  });
  const bundle = { id: 'b1', pageCount: 2, sources: [{ kind: 'invoice', startPage: 1, endPage: 2 }] };
  const first = checksQueue.ensure(bundle);
  assert.equal(first.pageCount, 2);
  assert.equal(first.invoicePageCount, 2);
  assert.equal(first.complete, false);
  assert.match(invoice.invoiceCheckSummary(first), /辅助检查排队中/);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, [['b1', 1]]);
  assert.match(invoice.invoiceCheckSummary(checksQueue.get('b1')), /正在自动检查第 1 页/);
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(calls, [['b1', 1], ['b1', 2]]);
  const done = checksQueue.get('b1');
  assert.equal(done.complete, true);
  assert.equal(invoice.invoiceCheckSummary(done),
    '辅助检查已完成 · 已检查 2/2 页 · 南京大学抬头 2 页 · 其他抬头 0 页 · 抬头待核对 0 页 · 疑似红章 2 页');
  checksQueue.dispose();
  assert.equal(checksQueue.ensure(bundle), undefined);
  assert.equal(invoice.invoiceCheckSummary(null), '发票辅助检查等待开始');
  assert.equal(invoice.invoiceCheckSummary({ pageCount: 0, analyses: [], errors: [] }), '未上传发票 · 补充材料请人工查看');
});

test('an auth failure marks every queued page, not just the one that failed', async () => {
  const queue = invoice.createInvoiceChecks(async () => {
    const error = new Error('登录已过期');
    error.status = 401;
    throw error;
  });
  queue.ensure({ id: 'b1', pageCount: 2, sources: [{ kind: 'invoice', startPage: 1, endPage: 2 }] });
  queue.ensure({ id: 'b2', pageCount: 1, sources: [{ kind: 'invoice', startPage: 1, endPage: 1 }] });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(queue.get('b1').errors.length, 2);
  assert.equal(queue.get('b2').errors.length, 1);
  assert.match(invoice.invoiceCheckSummary(queue.get('b1')), /辅助检查部分未完成 · 已检查 0\/2 页/);
  queue.dispose();
});

test('finance pages wait for the configured reviewer permissions before reading restricted lists', () => {
  const config = permissions => ({ workflow: { permissions, ledger: true, financeWorkspace: true } });
  for (const area of ['review', 'ledger', 'summary']) {
    assert.equal(contract.financeAccessNotice({ available: false, message: '暂停' }, area), '暂停');
    assert.match(contract.financeAccessNotice(config([]), area), /暂无财务审核权限/);
    for (const permission of ['view', 'final']) assert.equal(contract.financeAccessNotice(config([permission]), area), '');
  }
  for (const permission of ['initial', 'payment']) {
    assert.equal(contract.financeAccessNotice(config([permission]), 'ledger'), '');
    assert.match(contract.financeAccessNotice(config([permission]), 'summary'), /活动终审资料/);
  }
  const legacy = { workflow: { permissions: ['initial'] } };
  assert.match(contract.financeAccessNotice(legacy, 'ledger'), /台账暂不可用/);
  assert.equal(contract.financeAccessNotice(legacy, 'summary'), '');
});

test('ledger columns never offer identity or bank fields', () => {
  assert.equal(columns.LEDGER_COLUMNS.length, 13);
  assert.equal(columns.ITEM_LEDGER_COLUMNS.length, 30);
  assert.deepEqual(columns.ITEM_LEDGER_COLUMNS.slice(0, 13), columns.LEDGER_COLUMNS);
  const keys = columns.ITEM_LEDGER_COLUMNS.map((column) => column.key);
  for (const forbidden of ['studentId', 'idNumber', 'bankAccount', 'bankName', 'phone', 'email', 'qq', 'wechat']) {
    assert.equal(keys.includes(forbidden), false, forbidden);
  }
  assert.equal(columns.LEDGER_COLUMNS[0].label, '申请编号');
  assert.equal(columns.ITEM_LEDGER_COLUMNS.at(-1).label, '发票价税合计（识别结果）');
});

test('the printed fund account is the one the form and ledger share', () => {
  assert.equal(form.REIMBURSEMENT_FORM_FUND_ACCOUNT, '4301011309001041656');
});