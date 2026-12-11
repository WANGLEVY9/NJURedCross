import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bloodConfig,
  generatedBlood,
  bloodWeekArchived,
  bloodAttendanceOpen,
  registrationIsHistorical,
} from '../src/blood-lifecycle.js';
import {
  rosterReview,
  reviewTokenDigest,
  decodeRosterResult,
  encodeRosterResult,
  rosterRow,
  publishedRosterRow,
  rosterMailKey,
} from '../src/roster-review.js';
import { certificateStatus, registrationParticipant } from '../src/registration-profile.js';
import * as nativeBlood from '../../../public/app/shared/blood-lifecycle.js';
import * as nativeRoster from '../../../public/app/shared/roster-review.js';
import * as nativeProfile from '../../../public/app/shared/registration-profile.js';

const config = (value) => JSON.stringify(value);
const NOW = Date.parse('2026-12-20T10:00:00+08:00');

test('the three legacy-roster forwards are the native modules', () => {
  assert.equal(bloodConfig, nativeBlood.bloodConfig);
  assert.equal(generatedBlood, nativeBlood.generatedBlood);
  assert.equal(bloodWeekArchived, nativeBlood.bloodWeekArchived);
  assert.equal(bloodAttendanceOpen, nativeBlood.bloodAttendanceOpen);
  assert.equal(registrationIsHistorical, nativeBlood.registrationIsHistorical);
  assert.equal(rosterReview, nativeRoster.rosterReview);
  assert.equal(reviewTokenDigest, nativeRoster.reviewTokenDigest);
  assert.equal(decodeRosterResult, nativeRoster.decodeRosterResult);
  assert.equal(encodeRosterResult, nativeRoster.encodeRosterResult);
  assert.equal(rosterRow, nativeRoster.rosterRow);
  assert.equal(publishedRosterRow, nativeRoster.publishedRosterRow);
  assert.equal(rosterMailKey, nativeRoster.rosterMailKey);
  assert.equal(certificateStatus, nativeProfile.certificateStatus);
  assert.equal(registrationParticipant, nativeProfile.registrationParticipant);
});

test('blood attendance stays open until a shift review is submitted', () => {
  const event = {
    状态: '进行中',
    报名页配置: config({ source: { kind: 'generated_blood' }, blood: { start: '2026-12-20T08:00:00+08:00' } }),
  };
  assert.equal(generatedBlood(event), true);
  assert.equal(bloodWeekArchived(event), false);
  assert.equal(bloodAttendanceOpen(event, [], NOW), true);
  assert.equal(bloodAttendanceOpen(event, [], NOW - 8 * 3600_000), false);
  assert.equal(bloodAttendanceOpen(event, [{ 报名页配置: config({ runningReview: { status: 'submitted' } }) }], NOW), false);
  assert.equal(bloodAttendanceOpen({ ...event, 报名页配置: config({ source: { kind: 'generated_blood' }, bloodWeekArchive: true }) }, [], NOW), false);
  assert.deepEqual(bloodConfig({ 报名页配置: '{broken' }), {});
});

test('an open check-in window keeps a confirmed row out of history', () => {
  const base = { blood: true, status: '已确认', eventStatus: '已结束', weekArchived: true };
  assert.equal(registrationIsHistorical(base), true);
  assert.equal(registrationIsHistorical({ ...base, attendanceOpen: true, attendanceSubmitted: false }), false);
  assert.equal(registrationIsHistorical({ ...base, attendanceOpen: true, attendanceSubmitted: true }), true);
  assert.equal(registrationIsHistorical({ ...base, attendanceOpen: true, leaveStatus: '待审批' }), true);
  assert.equal(registrationIsHistorical({ blood: false, status: '已确认', eventStatus: '进行中' }), false);
  assert.equal(registrationIsHistorical({ blood: false, status: '已请假', eventStatus: '进行中' }), true);
});

test('roster state prefers the server attachment over the packed config', () => {
  const attached = { phase: 'review', revision: 4 };
  assert.equal(rosterReview({ rosterState: attached, 报名页配置: config({ rosterReview: { phase: 'old' } }) }), attached);
  assert.deepEqual(rosterReview({ 报名页配置: config({ rosterReview: { phase: 'old' } }) }), { phase: 'old' });
  assert.equal(rosterReview({ 报名页配置: '{broken' }), null);
  assert.equal(rosterReview(null), null);
});

test('the digest takes phase and revision, never the per-row results', () => {
  const review = { phase: 'review', revision: 3, results: 'inline', target: { a: 'Y1' } };
  assert.deepEqual(reviewTokenDigest(review), {
    phase: 'review',
    confirmedAt: '',
    closed: false,
    immediate: false,
    immediateCommit: false,
    results: 'inline',
    revision: 3,
  });
  assert.deepEqual(reviewTokenDigest({ ...review, target: { a: 'N1|理由' } }), reviewTokenDigest(review));
  assert.equal(reviewTokenDigest(null), null);
});

test('the compact result format round-trips and still reads legacy objects', () => {
  assert.equal(encodeRosterResult({ status: '已确认', version: 'v2' }), 'Yv2');
  assert.equal(encodeRosterResult({ status: '未入选', reason: '名额已满', version: 'v2' }), 'Nv2|名额已满');
  assert.equal(encodeRosterResult({ status: '未入选', version: 'v2' }, { withReason: false }), 'Nv2');
  assert.equal(encodeRosterResult({ status: '未知' }), '');
  assert.deepEqual(decodeRosterResult('Nv2|名额已满'), { status: '未入选', version: 'v2', reason: '名额已满' });
  assert.deepEqual(decodeRosterResult('Yv2'), { status: '已确认', version: 'v2', reason: '' });
  assert.deepEqual(decodeRosterResult('Nv2', { 处理说明: '旧理由' }), { status: '未入选', version: 'v2', reason: '旧理由' });
  assert.deepEqual(decodeRosterResult({ status: '已签到', reason: 'x', version: 'v1' }), { status: '已签到', reason: 'x', version: 'v1' });
  assert.equal(decodeRosterResult('Z1'), null);
  assert.equal(decodeRosterResult(null), null);
});

test('draft decisions overlay the row without touching the server copy', () => {
  const row = { _id: 'r1', 报名状态: '待筛选', 处理说明: '' };
  const event = { rosterState: { drafts: { r1: { decision: 'reject', reason: '名额已满' } } } };
  assert.deepEqual(rosterRow(event, row), { _id: 'r1', 报名状态: '未入选', 处理说明: '名额已满', rosterDraft: true });
  assert.equal(row.报名状态, '待筛选');
  assert.deepEqual(rosterRow({ rosterState: { drafts: { r1: { decision: 'confirm' } } } }, { ...row, 报名状态: '已请假' }), { ...row, 报名状态: '已请假' });
  assert.deepEqual(rosterRow({}, row), row);
});

test('a half-written publish never exposes the new results', () => {
  const row = { _id: 'r1', 报名ID: 'REG-1', 报名状态: '已确认' };
  const publishing = { phase: 'publishing', published: { r1: 'Nv2|名额已满' } };
  const published = publishedRosterRow({ rosterState: publishing }, row);
  assert.equal(published.报名状态, '未入选');
  assert.equal(published.是否报名成功, 'false');
  assert.equal(published.处理说明, '名额已满');
  const missing = publishedRosterRow({ rosterState: { phase: 'publishing', published: {} } }, row);
  assert.equal(missing.报名状态, '待筛选');
  assert.equal(publishedRosterRow({ rosterState: { phase: 'review' } }, row), row);
  assert.equal(rosterMailKey(row, publishing.published.r1), 'WF-RESULT:REG-1:no:v2');
  assert.equal(rosterMailKey(row, 'Yv2'), 'WF-RESULT:REG-1:yes:v2');
});

test('booking values override supplements and classify the certificate', () => {
  assert.equal(certificateStatus('否'), 'no');
  assert.equal(certificateStatus('是，红十字救护员'), 'yes');
  assert.equal(certificateStatus('CPR/AED'), 'unknown');
  assert.equal(certificateStatus(''), 'unknown');
  const profile = { campus: '仙林', department: '旧院系', phone: '100' };
  const merged = registrationParticipant({ 院系: '新院系', 急救证: '是（AHA）', 电话: '' }, profile);
  assert.equal(merged.department, '新院系');
  assert.equal(merged.campus, '仙林');
  assert.equal(merged.phone, '100');
  assert.equal(merged.certificateStatus, 'yes');
  assert.equal(profile.department, '旧院系');
});