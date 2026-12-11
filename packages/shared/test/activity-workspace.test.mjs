import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  WORKSPACE_STAGES,
  isWorkspaceNoticeAuto,
  normalizeWorkspaceDraft,
  workspaceCategories,
  workspaceDraftErrors,
  workspaceNotice,
  workspacePermissions,
  workspaceReviewerIds,
  workspaceStage,
} from '../src/activity-workspace.js';
import {
  WORKSPACE_STAGES as NATIVE_STAGES,
  normalizeWorkspaceDraft as nativeNormalize,
  workspacePermissions as nativePermissions,
  workspaceStage as nativeStage,
} from '../../../public/app/shared/activity-workspace.js';

const NOW = Date.parse('2026-12-11T00:00:00+08:00');

test('the forward is the native module, not a copy', () => {
  assert.equal(WORKSPACE_STAGES, NATIVE_STAGES);
  assert.equal(normalizeWorkspaceDraft, nativeNormalize);
  assert.equal(workspaceStage, nativeStage);
  assert.equal(workspacePermissions, nativePermissions);
  assert.deepEqual([...WORKSPACE_STAGES], ['草稿', '待审批', '报名中', '进行中', '时长审核', '已结束']);
});

test('the coarse bucket collapses both pre-publish statuses', () => {
  assert.equal(workspaceStage({ 状态: '待审核' }), '待审批');
  assert.equal(workspaceStage({ 状态: '可发布' }), '待审批');
  assert.equal(workspaceStage({ 状态: '待配置' }), '草稿');
  assert.equal(workspaceStage({ 状态: '已结束' }), '已结束');
  assert.equal(workspaceStage({ 状态: '未知状态' }), null);
});

test('registration and hours buckets depend on schedule and submission', () => {
  const scheduled = (publishAt) => ({ 状态: '报名中', 报名页配置: JSON.stringify({ publishAt }) });
  assert.equal(workspaceStage(scheduled('2026-12-20T10:00'), { now: NOW }), '待审批');
  assert.equal(workspaceStage(scheduled('2026-12-01T10:00'), { now: NOW }), '报名中');
  assert.equal(workspaceStage({ 状态: '进行中' }, { now: NOW, hoursSubmitted: true }), '时长审核');
  assert.equal(workspaceStage({ 状态: '进行中' }, { now: NOW }), '进行中');
});

test('region narrows the category list', () => {
  assert.equal(workspaceCategories().length, 7);
  assert.equal(workspaceCategories('suzhou').length, 5);
  assert.deepEqual(workspaceCategories('suzhou'), workspaceCategories().slice(0, 5));
});

test('normalisation trims, defaults and rejects unknown keys', () => {
  const draft = normalizeWorkspaceDraft({ name: '  测试活动  ' });
  assert.equal(draft.name, '测试活动');
  assert.equal(draft.category, '');
  assert.deepEqual(draft.positions, []);
  assert.equal(workspaceReviewerIds({}), undefined);

  assert.throws(
    () => normalizeWorkspaceDraft({ name: '测试活动', unexpected: 1 }),
    (error) => error.statusCode === 400 && error.code === 'activity_draft_invalid',
  );
  assert.throws(() => normalizeWorkspaceDraft({ region: 'nanjing' }), /请填写活动名称/);
});

test('an incomplete draft is saveable but reports its missing fields', () => {
  const errors = workspaceDraftErrors({ name: '测试活动' });
  for (const message of ['请填写活动地区', '请填写活动类别', '请填写岗位数量', '请填写报名通知']) {
    assert.ok(errors.includes(message), message);
  }
});

test('capabilities come only from verified region-bound evidence', () => {
  const event = { stage: '待审批', region: 'nanjing', ownerId: 'owner-a', category: '博爱中心' };
  const evidence = {
    verified: true,
    active: true,
    region: 'nanjing',
    role: 'presidium',
    actor: 'chair-b',
    categories: ['博爱中心'],
  };
  assert.deepEqual(workspacePermissions(event, evidence), {
    view: true,
    edit: true,
    review: true,
    recordHours: false,
    reviewHours: false,
  });
  const denied = { view: false, edit: false, review: false, recordHours: false, reviewHours: false };
  assert.deepEqual(workspacePermissions(event, { ...evidence, verified: false }), denied);
  assert.deepEqual(workspacePermissions(event, { ...evidence, region: 'suzhou' }), denied);
  assert.deepEqual(workspacePermissions(event, null), denied);
  assert.equal(workspacePermissions({ ...event, stage: '报名中' }, evidence).review, false);
  assert.equal(workspacePermissions({ ...event, stage: '时长审核' }, evidence).reviewHours, true);
});

test('generated notices are recognised, hand-written ones are not', () => {
  const content = { name: '测试活动' };
  assert.equal(isWorkspaceNoticeAuto({ ...content, notice: workspaceNotice(content) }), true);
  assert.equal(isWorkspaceNoticeAuto({ ...content, notice: '' }), true);
  assert.equal(isWorkspaceNoticeAuto({ ...content, notice: '手写的报名通知' }), false);
  assert.ok(workspaceNotice(content).includes('https://njuredcross.cn/events'));
});