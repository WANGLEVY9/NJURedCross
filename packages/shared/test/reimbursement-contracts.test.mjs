/**
 * The reimbursement forwards must be the native modules, not a re-implementation:
 * naming, the association window and the evidence rules are all decisions the
 * server also makes, so a drifted copy would let the form accept a claim the
 * server rejects.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as nativeLimits from '../../../public/app/shared/reimbursement-limits.js';
import * as nativeActivities from '../../../public/app/shared/reimbursement-activities.js';
import * as nativeFiles from '../../../public/app/shared/reimbursement-files.js';
import * as nativeRules from '../../../public/app/shared/reimbursement-material-rules.js';
import * as limits from '../src/reimbursement-limits.js';
import * as activities from '../src/reimbursement-activities.js';
import * as files from '../src/reimbursement-files.js';
import * as rules from '../src/reimbursement-material-rules.js';

test('every reimbursement forward exposes the native surface', () => {
  for (const [forwarded, native] of [[limits, nativeLimits], [activities, nativeActivities], [files, nativeFiles], [rules, nativeRules]]) {
    assert.deepEqual(Object.keys(forwarded).sort(), Object.keys(native).sort());
    for (const key of Object.keys(native)) assert.equal(forwarded[key], native[key], key);
  }
});

test('upload ceilings are the ones the local service enforces', () => {
  assert.deepEqual({ ...limits.UPLOAD_LIMITS }, { files: 10, fileMB: 30, totalMB: 100, pages: 100 });
  assert.equal(limits.MB, 1024 * 1024);
});

test('reimbursement uploads distinguish empty, large, unsupported and retained files', () => {
  const entry = (size, name = 'invoice.pdf') => ({ kind: 'invoice', file: { size, name } });
  const issue = (...files) => limits.reimbursementUploadIssue(files, ['pdf', 'png']);
  const full = entry(30 * limits.MB);
  assert.equal(issue(full), '');
  assert.match(issue(entry(0)), /文件内容为空/);
  assert.equal(issue({ ...entry(0), retained: true }, full), '');
  assert.match(issue(entry(full.file.size + 1)), /30 MB/);
  assert.equal(issue(full, full, full, entry(10 * limits.MB)), '');
  assert.match(issue(full, full, full, entry(10 * limits.MB + 1)), /100 MB/);
  assert.match(issue(...Array(11).fill(entry(1))), /10 份/);
  assert.match(issue(entry(1, 'image.png')), /发票请上传 PDF/);
  assert.equal(issue({ ...entry(1, 'image.PNG'), kind: 'supporting' }), '');
  assert.match(issue({ ...entry(1, 'image.gif'), kind: 'supporting' }), /补充材料支持 PDF、PNG/);
});

test('the association window is 30 calendar days in Asia/Shanghai', () => {
  const now = new Date('2026-12-11T10:00:00+08:00');
  // Anchor at UTC midnight so the sliced string is the Shanghai calendar day itself.
  const day = (offset) => new Date(Date.parse('2026-12-11T00:00:00Z') - offset * 86_400_000).toISOString().slice(0, 10);
  const rows = [
    { id: 'edge', name: '边界', date: day(30), campus: '南京' },
    { id: 'old', name: '过期', date: day(31), campus: '南京' },
    { id: 'future', name: '未来', date: day(-1), campus: '南京' },
    { id: 'nocampus', name: '无校区', date: day(3), campus: '' },
    { id: 'b', name: '乙', date: day(3), campus: '苏州校区', timeSlot: '13:00' },
    { id: 'a', name: '甲', date: day(3), campus: '苏州分部', timeSlot: '10:00' },
  ];
  assert.equal(day(30), '2026-11-11');
  assert.deepEqual(activities.recentReimbursementActivities(rows, now).map((row) => row.id), ['a', 'b', 'edge']);
  // Same-day ties break on pinyin name order (甲 < 无 < 乙), then on time slot.
  assert.deepEqual(activities.recentReimbursementActivities(rows, now, { requireCampus: false }).map((row) => row.id), ['a', 'nocampus', 'b', 'edge']);
});

test('campus aliases collapse to the two campuses the finance console groups by', () => {
  for (const value of ['南京', '仙林校区', '鼓楼', '浦口', '南京/仙林']) assert.equal(activities.reimbursementCampus(value), '南京', value);
  for (const value of ['苏州', '苏州校区', '苏州分部']) assert.equal(activities.reimbursementCampus(value), '苏州', value);
  assert.equal(activities.reimbursementCampus('无锡'), '');
  assert.equal(activities.reimbursementCampus(''), '');
});

test('the category axis is the activity catalogue, not the expense categories', () => {
  assert.equal(activities.REIMBURSEMENT_ACTIVITY_CATEGORIES, nativeActivities.REIMBURSEMENT_ACTIVITY_CATEGORIES);
  assert.deepEqual([...activities.REIMBURSEMENT_ACTIVITY_CATEGORIES], ['主席团专项', '博爱中心', '生命中心', '综事中心', '排班专项', '一加助残专项', '献血车专项']);
  assert.equal(activities.reimbursementActivityCategory({ category: '献血车专项' }), '献血车专项');
  assert.equal(activities.reimbursementActivityCategory({ category: '博爱类' }), '博爱中心');
  // Programme words like 志愿服务 are tags, not organisational categories.
  assert.equal(activities.reimbursementActivityCategory({ category: '志愿服务' }), '未分类');
  assert.equal(activities.reimbursementActivityCategory(null), '未分类');
  const options = activities.reimbursementCategoryOptions();
  assert.equal(options[0].value, '');
  assert.equal(options.some((option) => option.value === '未分类'), false);
  assert.equal(activities.reimbursementCategoryOptions('未分类').some((option) => option.value === '未分类'), true);
});

test('classified materials follow 报销人-条目-金额-文件类型', () => {
  assert.equal(
    files.materialFilename({ name: '张三', label: '宣传物料', kind: 'invoice', index: 0, amount: '128.50', originalName: 'scan.PDF' }),
    '张三-宣传物料-128.50-发票.pdf',
  );
  assert.equal(
    files.materialFilename({ name: '张三', label: '宣传物料', kind: 'supporting', index: 1, amount: '128.50', materialType: '付款截图', originalName: 'pay.png' }),
    '张三-宣传物料-128.50-付款截图-02.png',
  );
  assert.equal(
    files.materialFilename({
      name: '张三', category: '火车票/高铁票', label: '车票', kind: 'invoice', index: 0, purpose: '同伴教育培训',
      railJourney: { fromStation: '南京南', toStation: '苏州北', journey: '往返' },
    }),
    '张三-火车票-南京南-苏州北（往返）-同伴教育培训.pdf',
  );
  // Unsupported extensions fall back to pdf rather than emitting an unopenable name.
  assert.equal(files.materialFilename({ name: '张三', label: '材料', kind: 'supporting', index: 0, materialType: '其他', originalName: 'a.exe' }).endsWith('.pdf'), true);
  assert.equal(files.mergedFilename({ name: '张三', label: '宣传物料', amount: '128.50' }), '张三-宣传物料-128.50-合并版.pdf');
  assert.equal(files.supportingPacketFilename({ name: '张三', label: '宣传物料', amount: '128.50' }), '张三-宣传物料-128.50-报销补充材料.docx');
});

test('legacy generated names are aliased without touching stored originals', () => {
  assert.equal(files.currentMaterialName('张三-材料-发票-3.pdf', 'invoice'), '张三-材料-发票.pdf');
  assert.equal(files.currentMaterialName('张三-材料-其他材料-1.png', 'supporting', 1), '张三-材料-补充材料-02.png');
  assert.equal(files.currentMaterialName('原始扫描件.pdf', 'legacy'), '原始扫描件.pdf');
});

test('request-level naming prices each file from its own expense item', () => {
  const request = { name: '张三', purpose: '采购', amountCents: 20000, expenseItems: [{ id: 'i1', category: '物资采买', label: '耗材', amountCents: 12850 }] };
  const invoice = { kind: 'invoice', name: 'scan.pdf', originalName: 'scan.pdf', expenseItemId: 'i1' };
  assert.equal(files.requestMaterialFilename(request, invoice, 0, [invoice]), '张三-耗材-128.50-发票.pdf');
  const orphan = { kind: 'invoice', name: 'scan-发票-2.pdf', originalName: 'scan.pdf' };
  assert.equal(files.requestMaterialFilename(request, orphan, 0, [orphan]), 'scan-发票.pdf');
});

test('page selection separates invoices from supporting evidence', () => {
  const bundle = {
    pageCount: 5,
    sources: [
      { kind: 'invoice', startPage: 1, endPage: 2 },
      { kind: 'supporting', materialType: '付款截图', startPage: 3, endPage: 4 },
      { kind: 'supporting', materialType: '其他', startPage: 5, endPage: 5 },
    ],
  };
  assert.deepEqual(files.invoicePages(bundle), [1, 2]);
  assert.deepEqual(files.analysisPages(bundle), [1, 2]);
  assert.deepEqual(files.analysisPages(bundle, { includeSupporting: true }), [1, 2, 3, 4]);
  assert.deepEqual(files.invoicePages({ pageCount: 3 }), [1, 2, 3]);
});

test('evidence requirements are per category and add the meeting invitation', () => {
  assert.deepEqual(rules.requiredReimbursementMaterials('物资采买'), ['发票', '订单截图', '付款截图']);
  assert.deepEqual(rules.requiredReimbursementMaterials('物资采买', true), ['发票', '订单截图', '付款截图', '会议邀请函']);
  assert.deepEqual(rules.requiredReimbursementMaterials('火车票/高铁票'), ['发票']);
  assert.deepEqual(rules.requiredReimbursementMaterials('未知类别'), []);
  assert.equal(rules.SCHOOL_TAX_ID, '12100000466007458M');
  assert.equal(rules.REIMBURSEMENT_CATEGORIES.length, 7);
  assert.match(rules.reimbursementMaterialHint('发票'), /税号/);
});

test('material rules only apply to versioned claims', () => {
  const request = { name: '张三', expenseItems: [{ id: 'i1', category: '物资采买', label: '耗材', amountCents: 12850 }] };
  assert.deepEqual(rules.reimbursementMaterialIssues(request, []), []);

  const versioned = { ...request, materialRulesVersion: 1, singleOrderConfirmed: true, meetingRelated: false };
  const invoice = { kind: 'invoice', name: 'scan.pdf', originalName: 'scan.pdf', expenseItemId: 'i1' };
  const issues = rules.reimbursementMaterialIssues(versioned, [invoice]);
  assert.equal(issues.some((issue) => issue.includes('订单截图')), true);
  assert.equal(issues.some((issue) => issue.includes('付款截图')), true);
  assert.equal(issues.some((issue) => issue.includes('发票')), false);

  const complete = [
    invoice,
    { kind: 'supporting', materialType: '订单截图', originalName: 'order.png', expenseItemId: 'i1' },
    { kind: 'supporting', materialType: '付款截图', originalName: 'pay.png', expenseItemId: 'i1' },
  ];
  assert.deepEqual(rules.reimbursementMaterialIssues(versioned, complete), []);
  // A .doc invoice is not an original: the server cannot read its seal.
  assert.equal(rules.reimbursementMaterialIssues(versioned, [{ ...invoice, originalName: 'scan.doc' }, ...complete.slice(1)]).some((issue) => issue.includes('PDF 原件')), true);
});

test('a shared payment bill must be priced and explained exactly once', () => {
  const request = {
    materialRulesVersion: 1, singleOrderConfirmed: true, meetingRelated: false, name: '张三',
    expenseItems: [{ id: 'i1', category: '物资采买', label: '耗材', amountCents: 12850 }],
  };
  const base = [
    { kind: 'invoice', name: 'scan.pdf', originalName: 'scan.pdf', expenseItemId: 'i1' },
    { kind: 'supporting', materialType: '订单截图', originalName: 'order.png', expenseItemId: 'i1' },
    { kind: 'supporting', materialType: '共用付款账单', originalName: 'bill.png', expenseItemId: 'i1' },
  ];
  const issues = rules.reimbursementMaterialIssues(request, base);
  assert.equal(issues.some((issue) => issue.includes('分摊的实付金额')), true);
  assert.equal(issues.some((issue) => issue.includes('特殊情况说明')), true);
  assert.deepEqual(rules.reimbursementMaterialIssues({ ...request, sharedPaymentCents: 12850, voucherNote: '与另一订单共用' }, base), []);
  assert.equal(rules.reimbursementMaterialIssues({ ...request, sharedPaymentCents: 12850, voucherNote: '共用' }, [...base, { kind: 'supporting', materialType: '付款截图', originalName: 'pay.png', expenseItemId: 'i1' }]).some((issue) => issue.includes('共用付款账单请上传一份')), true);
});