/**
 * Outreach + community contracts: the forwards both domains depend on.
 * Each must be the native binding itself, and the semantics the slices rely on
 * (upload ceilings, roster wording, submission-view algebra) must agree with the
 * native single source of truth — including the Chinese strings, verbatim.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as limits from '../src/upload-limits.js';
import * as thumb from '../src/image-thumb.js';
import * as lookup from '../src/member-lookup.js';
import * as warmth from '../src/warmth-console.js';
import * as nativeLimits from '../../../public/app/shared/upload-limits.js';
import * as nativeThumb from '../../../public/app/core/image-thumb.js';
import * as nativePicker from '../../../public/app/ui/member-picker.js';
import * as nativeWarmth from '../../../public/app/shared/warmth-console.js';

test('every outreach/community forward is the native binding, not a copy', () => {
  for (const [forward, native] of [
    [limits, nativeLimits],
    [thumb, nativeThumb],
    [warmth, nativeWarmth],
  ]) {
    for (const [name, value] of Object.entries(forward)) {
      assert.equal(value, native[name], `forward diverged: ${name}`);
    }
  }
  assert.equal(lookup.memberCards, nativePicker.memberCards);
  assert.equal(lookup.memberLookupHint, nativePicker.memberLookupHint);
  assert.equal('memberPicker' in lookup, false, 'the DOM track must stay native-only');
});

test('upload ceilings and the per-file deadline come from one table', () => {
  assert.equal(limits.MB, 1024 * 1024);
  assert.equal(limits.DIRECT_UPLOAD_THRESHOLD_BYTES, 20 * limits.MB);
  assert.equal(limits.DIRECT_UPLOAD_MAX_BYTES, 500 * limits.MB);
  assert.equal(limits.RELAY_UPLOAD_MAX_BYTES, 128 * limits.MB);
  assert.deepEqual(limits.FILE_RULES.map((rule) => rule.kind), [
    'image', 'video', 'audio', 'pdf', 'spreadsheet', 'document', 'archive', 'design',
  ]);
  assert.equal(limits.fileRuleFor('image/png').maxSize, 100 * limits.MB);
  assert.equal(limits.fileRuleFor('application/octet-stream', '预算.xlsx').kind, 'spreadsheet');
  assert.equal(limits.fileRuleFor('application/octet-stream', '无扩展名'), null);
  assert.equal(limits.uploadTimeoutFor(0), 5 * 60 * 1000);
  assert.equal(limits.uploadTimeoutFor(500 * limits.MB), 30 * 60 * 1000);
  assert.ok(limits.uploadTimeoutFor(30 * limits.MB) > limits.uploadTimeoutFor(10 * limits.MB));
});

test('the thumbnail contract is frozen and makeThumbnail degrades instead of throwing', async () => {
  assert.equal(thumb.THUMB_MAX_EDGE, 480);
  assert.equal(thumb.THUMB_QUALITY, 0.72);
  assert.equal(await thumb.makeThumbnail(null), null);
});

test('roster lookup explains an incomplete student ID differently from an unknown member', () => {
  assert.equal(lookup.memberLookupHint(''), null);
  assert.equal(lookup.memberLookupHint('张三', { members: [{ name: '张三' }] }), null);
  assert.deepEqual(lookup.memberLookupHint(' 12345 ', { members: [] }), {
    tone: 'warning',
    title: '学号还没填完整',
    text: '「12345」只有 5 位，学号是 6–20 位数字，请补全后再查。',
  });
  assert.deepEqual(lookup.memberLookupHint('123456', { members: [] }), {
    tone: 'warning',
    title: '该成员未注册',
    text: '名册（全体成员表·26~27学年）里没有「123456」，无法登记为美编。请先核对姓名或学号是否写错；若确是新成员，需联系管理员补录名册，补录后再回来登记。',
  });
});

test('member cards collapse duplicate student IDs and count namesakes', () => {
  const cards = lookup.memberCards([
    { id: 'a', name: '张三', studentId: '2026001', faculty: '医学院' },
    { id: 'b', name: '张三', studentId: '2026001' },
    { id: 'c', name: '张三', studentId: '2026002' },
    { id: 'd', name: '', studentId: '2026003' },
    { id: 'e', name: '李四' },
  ]);
  assert.deepEqual(cards.map((card) => card.studentId), ['2026001', '2026002']);
  assert.deepEqual(cards.map((card) => card.sameName), [2, 2]);
  assert.equal(cards[0].label, '张三 · 2026001 · 医学院');
  assert.equal(cards[1].label, '张三 · 2026002');
});

test('console programme wording stays distinct from the portal', () => {
  assert.deepEqual({ ...warmth.PROGRAM_LABEL }, { birthday: '生日祝福', morning: '早安晚安' });
  assert.deepEqual({ ...warmth.FREQUENCY_LABEL }, { once: '只参加一次', weekly: '按周期接收' });
  assert.deepEqual([...warmth.ACTIVE_ENROLLMENT_STATUSES], ['待人工确认', '已确认']);
});

test('submission review order puts undecided work first and sinks unknown statuses', () => {
  assert.equal(warmth.submissionReviewRank('待审核'), 0);
  assert.equal(warmth.submissionReviewRank('需修改'), 1);
  assert.equal(warmth.submissionReviewRank('已拒绝'), 2);
  assert.equal(warmth.submissionReviewRank('已通过'), 4);
  assert.equal(warmth.submissionReviewRank(undefined), 4);
  const sorted = ['已通过', '已拒绝', '待审核', '需修改'].sort(
    (a, b) => warmth.submissionReviewRank(a) - warmth.submissionReviewRank(b),
  );
  assert.deepEqual(sorted, ['待审核', '需修改', '已拒绝', '已通过']);
});

test('each submission lands in exactly one view, and unknown statuses stay actionable', () => {
  assert.equal(warmth.submissionViewOf({ status: '待审核' }), 'active');
  assert.equal(warmth.submissionViewOf({ status: '需修改' }), 'revision');
  assert.equal(warmth.submissionViewOf({ status: '已通过' }), 'approved');
  assert.equal(warmth.submissionViewOf({ status: '已拒绝' }), 'rejected');
  assert.equal(warmth.submissionViewOf({ status: '历史遗留' }), 'active');
  assert.equal(warmth.submissionViewOf(null), 'active');
});

test('incremental review moves one count between views without refetching the pool', () => {
  const stats = { pending: 3, returned: 1, approved: 4, rejected: 2 };
  const next = warmth.adjustSubmissionStats(stats, '待审核', '已通过');
  assert.deepEqual(next, { pending: 2, returned: 1, approved: 5, rejected: 2 });
  assert.deepEqual(stats, { pending: 3, returned: 1, approved: 4, rejected: 2 }, 'must not mutate the input');
  assert.deepEqual(warmth.adjustSubmissionStats({ pending: 0 }, '待审核', '已拒绝'), { pending: 0, rejected: 1 });
  assert.deepEqual(warmth.adjustSubmissionStats({ pending: 2 }, '历史遗留', '历史遗留'), { pending: 2 });
  assert.deepEqual(warmth.adjustSubmissionStats(null, '待审核', '需修改'), { pending: 0, returned: 1 });
});

test('both native community branches read the shared vocabulary instead of redeclaring it', () => {
  for (const page of ['community-birthday.js', 'community-legacy.js']) {
    const source = readFileSync(new URL(`../../../public/app/console/pages/${page}`, import.meta.url), 'utf8');
    assert.match(source, /from '\.\.\/\.\.\/shared\/warmth-console\.js'/, `${page} must import the shared module`);
    assert.equal(/const PROGRAM_LABEL\s*=/.test(source), false, `${page} redeclares PROGRAM_LABEL`);
    assert.equal(/const FREQUENCY_LABEL\s*=/.test(source), false, `${page} redeclares FREQUENCY_LABEL`);
  }
});