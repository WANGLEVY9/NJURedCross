/**
 * The display forwards must stay identical to the native modules they wrap.
 * A forward that silently drops or re-implements an export is how the console
 * and the portal start disagree about a date, a deep link or a missing field.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as nativeFormat from '../../../public/app/core/format.js';
import * as format from '../src/format.js';
import { taskRoute } from '../src/task-route.js';
import { missingProfileFields, profileConflictMessage } from '../src/profile-completeness.js';
import * as nativeUploadRetry from '../../../public/app/core/upload-retry.js';
import * as uploadRetry from '../src/upload-retry.js';
import * as nativeMaterialsModel from '../../../public/app/console/materials-model.js';
import * as materialsModel from '../src/materials-model.js';
import {
  ACTIVITY_FEEDBACK_ANSWER_LIMIT,
  ACTIVITY_FEEDBACK_FORMS,
} from '../src/activity-taxonomy.js';

test('format forwards every native export except statusTone', () => {
  // statusTone forwards through ./status-tone, which pairs it with statusFor.
  const expected = Object.keys(nativeFormat).filter((name) => name !== 'statusTone').sort();
  assert.deepEqual(Object.keys(format).sort(), expected);
  for (const name of expected) assert.equal(format[name], nativeFormat[name], `not the same function: ${name}`);
  assert.equal('statusTone' in format, false);
});

test('format renders in Asia/Shanghai, not the host timezone', () => {
  // 16:30Z is already the next day in Shanghai; a host-TZ formatter says 15.
  assert.equal(format.dayOfMonth('2026-09-15T16:30:00Z'), '16');
  assert.equal(format.toDate('2026-09-15 14:30') instanceof Date, true);
  assert.equal(format.toDate('not a date'), null);
  assert.match(format.todayISO(), /^\d{4}-\d{2}-\d{2}$/);
});

test('format keeps the display conventions the pages rely on', () => {
  assert.equal(format.timeSlot('14:30:00'), '14:30');
  assert.equal(format.int('12.6'), '13');
  assert.equal(format.percent(1, 4), '25%');
  assert.equal(format.percent(1, 0), '—');
  assert.equal(format.ratio(5, 0), 0);
  assert.equal(format.bytes(2048), '2 KB');
  assert.equal(format.maskName('张三丰'), '张＊＊');
  assert.equal(format.initials('Ada Lovelace'), 'AL');
  assert.equal(format.shortCode('BX-ABCDEFGHIJ'), 'BX-…EFGHIJ');
  assert.equal(format.dateRange(null, null), '时间待定');
  assert.equal(format.activityDateRange(null, null), '日期待公布');
  assert.equal(format.priorityLabel('high'), '高优先级');
  assert.equal(format.priorityLabel(undefined), '待分类');
});

/** Assert the query as a set of entries: URLSearchParams order is an implementation detail. */
function query(href) {
  return Object.fromEntries(new URL(href, 'http://x').searchParams);
}

test('taskRoute builds the deep link each console board reads', () => {
  assert.equal(taskRoute({ view: 'nope' }), null);
  assert.equal(taskRoute(null), null);

  assert.equal(taskRoute({ view: 'outreach', target: { kind: 'submission', id: 'S1' } }), '/console/outreach?tab=public&submission=S1');
  assert.deepEqual(query(taskRoute({ view: 'outreach', target: { kind: 'campaign', id: 'C1' } })), { tab: 'board', campaign: 'C1' });
  assert.deepEqual(query(taskRoute({ view: 'community', target: { kind: 'interest', id: 'I1', program: 'birthday' } })), { program: 'birthday', tab: 'interests', interest: 'I1' });
  assert.deepEqual(query(taskRoute({ view: 'volunteers', target: { kind: 'hours', id: 'H1' } })), { hours: 'H1' });
  assert.deepEqual(query(taskRoute({ view: 'events', target: { kind: 'event', id: 'E1' } })), { event: 'E1', scope: 'session', mode: 'all', tab: 'overview' });
  assert.deepEqual(query(taskRoute({ view: 'events', target: { kind: 'event', id: 'E1', mode: 'trash' } })), { event: 'E1', scope: 'session', mode: 'trash', tab: 'overview' });
  assert.deepEqual(query(taskRoute({ view: 'activities', target: { kind: 'draft', id: 'D1' } })), { draft: 'D1' });
  assert.deepEqual(query(taskRoute({ view: 'events', target: { kind: 'source', id: 'managed:abc' } })), { source: 'managed:abc', mode: 'sources', tab: 'overview' });
  assert.deepEqual(query(taskRoute({ view: 'materials', target: { kind: 'inventory', id: 'M1' } })), { tab: 'inventory', inventory: 'M1' });
});

test('taskRoute falls back to the bare board when the target is unusable', () => {
  // A notification must still land on the right board rather than be dropped.
  assert.equal(taskRoute({ view: 'outreach' }), '/console/outreach');
  assert.equal(taskRoute({ view: 'outreach', target: { kind: 'submission', id: '  ' } }), '/console/outreach');
  assert.equal(taskRoute({ view: 'community', target: { kind: 'interest', id: 'I1', program: 'other' } }), '/console/community');
  assert.equal(taskRoute({ view: 'events', target: { kind: 'source', id: 'plain:abc' } }), '/console/events');
  assert.equal(taskRoute({ view: 'materials', target: { kind: 'unknown', id: 'M1' } }), '/console/materials');
  assert.equal(taskRoute({ view: 'services', target: { kind: 'hours', id: 'H1' } }), '/console/volunteers?hours=H1');
});

test('missingProfileFields lists the booking identity in form order', () => {
  assert.deepEqual(missingProfileFields(), [
    '真实姓名', '学号', '校区', '院系', 'QQ号', '微信号', '性别', '手机号', '急救证',
  ]);
  assert.deepEqual(missingProfileFields({
    realName: '合成申请人', studentId: '20260001', campus: '仙林', department: '计算机学院',
    qq: '12345678', wechat: 'synthetic', gender: '女', phone: '13800000000',
  }), ['急救证']);
  // Malformed contact values count as missing, not as present.
  assert.deepEqual(missingProfileFields({
    realName: '合成申请人', studentId: '20260001', campus: '仙林', department: '计算机学院',
    qq: '12', wechat: 'synthetic', gender: '女', phone: '123',
  }), ['QQ号', '手机号', '急救证']);
});

test('a verified admin may stand in their email local part for a student number', () => {
  const admin = { role: 'platform_admin', emailVerified: true, email: '20260001@nju.edu.cn' };
  assert.equal(missingProfileFields(admin).includes('学号'), false);
  // The stand-in still has to look like a student number: a name-based staff
  // email does not satisfy the field, so the reminder keeps asking for it.
  assert.equal(missingProfileFields({ ...admin, email: 'staff@nju.edu.cn' }).includes('学号'), true);
  assert.equal(missingProfileFields({ ...admin, emailVerified: false }).includes('学号'), true);
  assert.equal(missingProfileFields({ ...admin, role: 'member' }).includes('学号'), true);
  assert.equal(missingProfileFields({ ...admin, role: 'super_admin' }).includes('学号'), false);
});

test('profileConflictMessage separates a conflict from an unlinked profile', () => {
  assert.equal(profileConflictMessage({ conflictFields: ['phone', 'campus'] }), '网站与志愿服务平台的手机号、校区存在不同修改，请核对后保存。');
  assert.equal(profileConflictMessage({ conflictFields: ['unknown'] }), '志愿资料暂未关联。');
  assert.equal(profileConflictMessage({}), '志愿资料暂未关联。');
});

test('activity-taxonomy forwards the feedback schemas the drawer renders', () => {
  assert.equal(ACTIVITY_FEEDBACK_ANSWER_LIMIT, 200);
  assert.deepEqual(Object.keys(ACTIVITY_FEEDBACK_FORMS), ['simple-rating', 'short-summary', 'ihl']);
  assert.equal(ACTIVITY_FEEDBACK_FORMS.ihl.fields.length, 5);
  assert.deepEqual(ACTIVITY_FEEDBACK_FORMS['simple-rating'].fields, [['rating', '评分'], ['suggestions', '意见建议']]);
});

test('upload-retry forwards every native export as the same value', () => {
  assert.deepEqual(Object.keys(uploadRetry).sort(), Object.keys(nativeUploadRetry).sort());
  for (const name of Object.keys(nativeUploadRetry)) {
    assert.equal(uploadRetry[name], nativeUploadRetry[name], `not the same export: ${name}`);
  }
});

test('the upload deadline is 30 minutes, not the 120s the source prose claims', () => {
  assert.equal(uploadRetry.UPLOAD_TIMEOUT_MS, 30 * 60 * 1000);
  assert.equal(uploadRetry.UPLOAD_AUTO_RETRIES, 2);
  assert.deepEqual([...uploadRetry.UPLOAD_RETRY_DELAYS], [2000, 5000]);
});

test('a dropped connection retries, a business rejection never does', () => {
  const { isRetryableUploadError } = uploadRetry;
  // status 0 is what the browser reports for a reset/dropped/timed-out request.
  assert.equal(isRetryableUploadError({ status: 0 }), true);
  assert.equal(isRetryableUploadError({ status: 502 }), true);
  assert.equal(isRetryableUploadError({ status: 599 }), true);
  // An error object with no status reads as 0, so it retries rather than stalls.
  assert.equal(isRetryableUploadError({ code: 'media_upload_failed' }), true);

  assert.equal(isRetryableUploadError({ status: 413 }), false);
  assert.equal(isRetryableUploadError({ status: 415 }), false);
  assert.equal(isRetryableUploadError({ status: 429 }), false);
  assert.equal(isRetryableUploadError({ status: 408 }), false);
  assert.equal(isRetryableUploadError({ status: 401 }), false);
  assert.equal(isRetryableUploadError({ status: 499 }), false);
  assert.equal(isRetryableUploadError({ status: 600 }), false);

  // The user cancelled: the code wins over a status that would otherwise retry.
  assert.equal(isRetryableUploadError({ status: 0, code: 'aborted' }), false);
  // A non-object argument is a caller bug, not a licence to silently re-upload.
  assert.equal(isRetryableUploadError(null), false);
  assert.equal(isRetryableUploadError(undefined), false);
  assert.equal(isRetryableUploadError('network'), false);
  assert.equal(isRetryableUploadError(0), false);
});

test('uploadRetryDelay clamps instead of returning undefined past the last attempt', () => {
  assert.equal(uploadRetry.uploadRetryDelay(0), 2000);
  assert.equal(uploadRetry.uploadRetryDelay(1), 5000);
  assert.equal(uploadRetry.uploadRetryDelay(9), 5000);
  assert.equal(uploadRetry.uploadRetryDelay(-3), 2000);
  assert.equal(uploadRetry.uploadRetryDelay(Number.NaN), 2000);
});

test('metadata-only failure switches the UI from retry to awaiting an administrator', () => {
  const { isMetadataOnlyFailure } = uploadRetry;
  // Direct upload puts the code at the top level; the relay puts it in failed[].
  assert.equal(isMetadataOnlyFailure({ code: 'media_metadata_failed' }), true);
  assert.equal(isMetadataOnlyFailure({ detail: { failed: [{ code: 'media_metadata_failed' }] } }), true);
  assert.equal(isMetadataOnlyFailure({
    detail: { failed: [{ code: 'media_metadata_failed' }, { code: 'media_metadata_failed' }] },
  }), true);
  // One genuinely failed file means a retry is still worth offering.
  assert.equal(isMetadataOnlyFailure({
    detail: { failed: [{ code: 'media_metadata_failed' }, { code: 'too_large' }] },
  }), false);
  assert.equal(isMetadataOnlyFailure({ detail: { failed: [] } }), false);
  assert.equal(isMetadataOnlyFailure({ detail: { failed: [{}] } }), false);
  assert.equal(isMetadataOnlyFailure({ detail: {} }), false);
  assert.equal(isMetadataOnlyFailure({ code: 'aborted' }), false);
  assert.equal(isMetadataOnlyFailure(null), false);
});

test('materials-model forwards every native export as the same value', () => {
  const expected = Object.keys(nativeMaterialsModel).sort();
  assert.deepEqual(Object.keys(materialsModel).sort(), expected);
  for (const name of expected) {
    assert.equal(materialsModel[name], nativeMaterialsModel[name], `not the same value: ${name}`);
  }
});

test('returnProgress counts outstanding pieces and falls back to the requested quantity', () => {
  const { returnProgress, returnPreview } = materialsModel;
  assert.deepEqual(returnProgress({ checkoutQuantity: 4, returnedQuantity: 2, lossQuantity: 1 }), {
    borrowed: 4, returned: 2, loss: 1, outstanding: 1,
  });
  // Nothing checked out yet: the requested quantity is what the applicant owes.
  assert.deepEqual(returnProgress({ quantity: 5 }), { borrowed: 5, returned: 0, loss: 0, outstanding: 5 });
  assert.deepEqual(returnProgress({}), { borrowed: 0, returned: 0, loss: 0, outstanding: 0 });
  // Over-returning clamps at zero rather than going negative.
  assert.equal(returnProgress({ checkoutQuantity: 1, returnedQuantity: 9 }).outstanding, 0);

  assert.deepEqual(returnPreview({ checkoutQuantity: 4, returnedQuantity: 2, lossQuantity: 1 }, 2, 1), {
    borrowed: 4, returned: 4, loss: 2, outstanding: 0, exceeds: true,
  });
  assert.deepEqual(returnPreview({ checkoutQuantity: 4, returnedQuantity: 2, lossQuantity: 1 }, 1, 0), {
    borrowed: 4, returned: 3, loss: 1, outstanding: 0, exceeds: false,
  });
});

// These are the projected API rows the overview endpoint actually returns, not the
// raw SeaTable-shaped rows in lib/materials/fixtures.js (those use Chinese column
// names and would make every predicate below silently false).
const MATERIAL_APPLICATIONS = {
  pending: { id: 'synthetic-pending', status: '待审批', approval: '待审核', quantity: 2, checkoutQuantity: 0, returnedQuantity: 0, lossQuantity: 0, returnProgress: 'not-borrowed', returned: false, syncPending: false, assetCode: '', requestedAssetCode: '', actualBorrowDate: null },
  approved: { id: 'synthetic-approved', status: '开始', approval: '审批通过', quantity: 2, checkoutQuantity: 0, returnedQuantity: 0, lossQuantity: 0, returnProgress: 'not-borrowed', returned: false, syncPending: false, assetCode: '', requestedAssetCode: '', actualBorrowDate: null },
  partial: { id: 'synthetic-partial', status: '借出（物资）', approval: '审批通过', quantity: 4, checkoutQuantity: 4, returnedQuantity: 2, lossQuantity: 1, returnProgress: 'partial', returned: false, syncPending: false, assetCode: 'NJU-RC-synthetic-kit', requestedAssetCode: '', actualBorrowDate: '2026-10-02' },
  sync: { id: 'synthetic-sync', status: '开始', approval: '审批通过', quantity: 1, checkoutQuantity: 1, returnedQuantity: 0, lossQuantity: 0, returnProgress: 'not-returned', returned: false, syncPending: true, assetCode: 'NJU-RC-synthetic-camera', requestedAssetCode: '', actualBorrowDate: null },
};

test('applicationActions gates on sync, verification and the borrowed state', () => {
  const { applicationActions } = materialsModel;
  const { pending, approved, partial, sync } = MATERIAL_APPLICATIONS;
  assert.equal(applicationActions(pending).canApprove, true);
  assert.equal(applicationActions(pending).canCheckout, false);
  assert.equal(applicationActions(approved).canCheckout, true);
  assert.equal(applicationActions(approved).canApprove, false);
  assert.equal(applicationActions(sync).canCheckout, false);
  assert.equal(applicationActions(partial).canReturn, true);
  assert.equal(applicationActions(partial).canCheckout, false);
  // A pending sync blocks every action, including a return that is otherwise due.
  assert.equal(applicationActions({ ...partial, syncPending: true }).canReturn, false);
  assert.equal(applicationActions({ ...partial, returnProgress: 'unverified' }).canReturn, false);
  assert.equal(applicationActions({ ...partial, returned: true }).canReturn, false);
  // Without an asset code there is nothing to scan back in.
  assert.equal(applicationActions({ ...partial, assetCode: '' }).canReturn, false);
  // Fully returned: nothing outstanding, so no return action.
  assert.equal(applicationActions({ ...partial, returnedQuantity: 3 }).canReturn, false);
});

test('movementApplications only selects for the two borrowing reasons', () => {
  const { movementApplications } = materialsModel;
  const rows = Object.values(MATERIAL_APPLICATIONS);
  const kit = { code: 'NJU-RC-synthetic-kit' };
  assert.deepEqual(movementApplications(rows, kit, '借用归还').map((row) => row.id), ['synthetic-partial']);
  assert.deepEqual(movementApplications(rows, null, '借用归还').map((row) => row.id), ['synthetic-partial']);
  // A different asset cannot receive this application's return.
  assert.deepEqual(movementApplications(rows, { code: 'NJU-RC-synthetic-tent' }, '借用归还'), []);
  assert.deepEqual(movementApplications(rows, null, '借用备货').map((row) => row.id), ['synthetic-approved']);
  for (const reason of ['采购', '捐赠', '调拨', '其他', '领用', '消耗', '']) {
    assert.deepEqual(movementApplications(rows, null, reason), [], reason);
  }
});

test('csvCell neutralises spreadsheet formulas, not just quotes', () => {
  const { csvCell } = materialsModel;
  assert.equal(csvCell('=1+1'), '"\'=1+1"');
  assert.equal(csvCell('  @SUM(A1)'), '"\'  @SUM(A1)"');
  assert.equal(csvCell('-5'), '"\'-5"');
  assert.equal(csvCell('\tleading tab'), '"\'\tleading tab"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell('普通文本'), '"普通文本"');
  assert.equal(csvCell(null), '""');
  assert.equal(csvCell(0), '"0"');
});

test('integerInput rejects zero by default and anything non-integer', () => {
  const { integerInput } = materialsModel;
  assert.equal(integerInput('0'), null);
  assert.equal(integerInput('0', { allowZero: true }), 0);
  assert.equal(integerInput('2.5'), null);
  assert.equal(integerInput('-3'), null);
  assert.equal(integerInput(' 7 '), 7);
  assert.equal(integerInput(''), null);
  assert.equal(integerInput(null), null);
  assert.equal(integerInput('9007199254740993'), null);
});

test('inventory capability and availability guards keep their narrow scope', () => {
  const { inventoryLifecycleEnabled, inventoryOperationAllowed, MOVEMENT_REASONS } = materialsModel;
  const payload = { capabilities: { inventoryLifecycle: { mode: 'local-demo', create: true, availability: false } } };
  assert.equal(inventoryLifecycleEnabled(payload, 'create'), true);
  assert.equal(inventoryLifecycleEnabled(payload, 'availability'), false);
  assert.equal(inventoryLifecycleEnabled({ capabilities: { inventoryLifecycle: { mode: 'other', create: true } } }, 'create'), false);
  assert.equal(inventoryLifecycleEnabled(null, 'create'), false);
  assert.equal(inventoryLifecycleEnabled({}, 'create'), false);
  // Disabling an item stops stock movement, never an audit or a write-off.
  assert.equal(inventoryOperationAllowed({ availability: 'disabled' }, '入库'), false);
  assert.equal(inventoryOperationAllowed({ availability: 'disabled' }, '出库'), false);
  assert.equal(inventoryOperationAllowed({ availability: 'disabled' }, '盘点增加'), true);
  assert.equal(inventoryOperationAllowed({ availability: 'disabled' }, '报损'), true);
  assert.equal(inventoryOperationAllowed(null, '入库'), true);
  assert.deepEqual([...MOVEMENT_REASONS.in], ['采购', '捐赠', '调拨', '其他', '借用归还']);
  assert.deepEqual([...MOVEMENT_REASONS.out], ['借用备货', '领用', '消耗']);
});

test('flowsCsv keeps the BOM, the CRLF line endings and the 15-column order', () => {
  const { flowsCsv } = materialsModel;
  const header = [
    '流水ID', '申请ID', '操作', '物资', '资产编码', '数量', '损耗', '操作前库存',
    '操作后库存', '操作人', '时间', '去向', '操作备注', '待同步', '核查记录',
  ].map((label) => `"${label}"`).join(',');
  const csv = flowsCsv([{
    id: 'SYNTH-1', applicationId: 'synthetic-partial', operation: '归还', material: '急救箱（合成）',
    assetCode: 'NJU-RC-synthetic-kit', quantity: 2, loss: 1, before: 8, after: 10,
    operator: '本地合成管理员', date: '2026-10-03', destination: '合成借用活动', note: '',
    syncPending: true, resolution: { note: '合成核查' },
  }]);
  assert.equal(csv, `\uFEFF${header}\r\n${[
    '"SYNTH-1"', '"synthetic-partial"', '"归还"', '"急救箱（合成）"', '"NJU-RC-synthetic-kit"',
    '"2"', '"1"', '"8"', '"10"', '"本地合成管理员"', '"2026-10-03"', '"合成借用活动"', '""',
    '"是"', '"{""note"":""合成核查""}"',
  ].join(',')}\r\n`);
  // An empty ledger still emits the header, so the export is never a zero-byte file.
  assert.equal(flowsCsv([]), `\uFEFF${header}\r\n`);
  assert.equal(flowsCsv([{ syncPending: false }]).includes('"否"'), true);
});