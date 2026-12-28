/**
 * The agent step machine and draft schema are enforced on the server too. A
 * drifted forward would let the page confirm a step the server refuses, or show
 * a draft as complete while the server still lists missing fields.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as nativeWorkflow from '../../../public/app/shared/agent-workflow.js';
import * as nativeCandidate from '../../../public/app/shared/agent-draft-candidate.js';
import * as nativeRevision from '../../../public/app/shared/agent-draft-revision.js';
import * as workflow from '../src/agent-workflow.js';
import * as candidate from '../src/agent-draft-candidate.js';
import * as revision from '../src/agent-draft-revision.js';

test('all three agent modules forward every native export by identity', () => {
  for (const [forwarded, native] of [
    [workflow, nativeWorkflow],
    [candidate, nativeCandidate],
    [revision, nativeRevision],
  ]) {
    const expected = Object.keys(native).sort();
    assert.deepEqual(Object.keys(forwarded).sort(), expected);
    for (const name of expected) assert.equal(forwarded[name], native[name], `not the same binding: ${name}`);
  }
});

test('each flow declares its own draft step and permission scope', () => {
  assert.deepEqual(Object.keys(workflow.AGENT_FLOWS).sort(), ['activity', 'design', 'writing']);
  assert.equal(workflow.AGENT_FLOWS.activity.scope, 'events');
  assert.equal(workflow.AGENT_FLOWS.writing.scope, 'outreach');
  assert.equal(workflow.AGENT_FLOWS.design.scope, 'outreach');
  for (const mode of ['activity', 'writing', 'design']) {
    const ids = workflow.AGENT_FLOWS[mode].steps.map((step) => step.id);
    assert.ok(ids.includes(candidate.AGENT_DRAFT_STEPS[mode]), `${mode} draft step is not in its flow`);
  }
});

test('a new task starts pending at its first step', () => {
  const task = workflow.createAgentTask({ id: 'T1', mode: 'writing', brief: '写一篇献血推文', now: '2026-12-12T00:00:00.000Z' });
  assert.equal(task.status, 'awaiting_input');
  assert.equal(task.steps.length, workflow.AGENT_FLOWS.writing.steps.length);
  assert.ok(task.steps.every((step) => step.status === 'pending' && step.output === null));
  assert.equal(workflow.getActiveAgentStep(task).id, 'brief');
});

test('only the active step accepts a result, and only a ready step confirms', () => {
  const task = workflow.createAgentTask({ id: 'T1', mode: 'design', brief: '做一版海报' });
  const output = { title: '配色', summary: '主色取自会徽', items: ['红', '白'] };

  assert.throws(() => workflow.stageAgentResult(task, { stepId: 'layout', output }), /只能生成当前步骤的结果/);
  assert.throws(() => workflow.confirmAgentStep(task, 'brief'), /尚无可确认的结果/);

  const staged = workflow.stageAgentResult(task, { stepId: 'brief', output });
  assert.equal(staged.status, 'awaiting_confirmation');
  assert.equal(staged.steps[0].status, 'ready');
  assert.equal(task.steps[0].status, 'pending', 'the input task must not be mutated');

  const confirmed = workflow.confirmAgentStep(staged, 'brief');
  assert.equal(confirmed.steps[0].status, 'confirmed');
  assert.equal(confirmed.status, 'awaiting_input');
  assert.equal(workflow.getActiveAgentStep(confirmed).id, 'layout');
});

test('a malformed result is rejected rather than stored', () => {
  const task = workflow.createAgentTask({ id: 'T1', mode: 'activity', brief: '筹备献血车' });
  assert.throws(
    () => workflow.stageAgentResult(task, { stepId: 'brief', output: { title: 'x', summary: 'y', items: 'not-an-array' } }),
    /步骤结果格式不正确/,
  );
  assert.throws(
    () => workflow.stageAgentResult(task, { stepId: 'brief', output: { title: '', summary: 'y', items: [] } }),
    /结果标题为空或超过长度限制/,
  );
});

test('confirming the last step settles the task', () => {
  let task = workflow.createAgentTask({ id: 'T1', mode: 'writing', brief: '写推文' });
  for (const step of workflow.AGENT_FLOWS.writing.steps) {
    task = workflow.stageAgentResult(task, { stepId: step.id, output: { title: 't', summary: 's', items: ['i'] } });
    task = workflow.confirmAgentStep(task, step.id);
  }
  assert.equal(task.status, 'draft_ready');
  assert.equal(workflow.getActiveAgentStep(task), null);
});

test('draft normalisation is total and refuses unknown fields', () => {
  for (const mode of ['activity', 'writing', 'design']) {
    const empty = candidate.normalizeAgentDraftCandidate(mode, {});
    assert.ok(Object.keys(empty).length > 0, `${mode} has no schema`);
    assert.ok(Object.values(empty).every((value) => value !== undefined && value !== null));
    assert.throws(() => candidate.normalizeAgentDraftCandidate(mode, { notAField: 1 }), /不支持的字段/);
    assert.throws(() => candidate.normalizeAgentDraftCandidate(mode, null), /候选草稿格式不正确/);
    assert.throws(() => candidate.normalizeAgentDraftCandidate(mode, []), /候选草稿格式不正确/);

    const assessed = candidate.assessAgentDraftCandidate(mode, {});
    assert.equal(assessed.complete, false);
    assert.ok(Object.keys(assessed.issues).length > 0, `${mode} empty draft reports no missing field`);
    assert.deepEqual(assessed.draft, empty);
  }
});

test('issues are keyed by field, and filling them clears the audit', () => {
  const empty = candidate.assessAgentDraftCandidate('writing', {});
  assert.deepEqual(Object.keys(empty.issues).sort(), ['body', 'title']);
  assert.equal(empty.issues.title, '请填写推文标题');

  const filled = candidate.assessAgentDraftCandidate('writing', { title: '献血预告', body: '本周三校医院' });
  assert.equal(filled.complete, true);
  assert.deepEqual(filled.issues, {});
});

test('numeric fields coerce from strings and null collapses to empty', () => {
  assert.equal(candidate.normalizeAgentDraftCandidate('activity', { capacity: '12' }).capacity, 12);
  assert.equal(candidate.normalizeAgentDraftCandidate('writing', { title: null }).title, '');
});

/* ---- Revision algebra ---------------------------------------------------- */

function savedWritingTask(overrides = {}) {
  return {
    id: 'T1',
    mode: 'writing',
    status: 'draft_ready',
    steps: [{ id: candidate.AGENT_DRAFT_STEPS.writing, status: 'confirmed', output: null }],
    writingDraft: { title: '献血预告', body: '本周三校医院' },
    ...overrides,
  };
}

test('a revision needs a confirmed draft step and a saved draft', () => {
  const task = savedWritingTask();
  assert.equal(revision.savedAgentDraft(task).title, '献血预告');
  assert.equal(revision.savedAgentDraft(task).closing, '', 'absent fields normalise to empty');

  assert.throws(() => revision.savedAgentDraft({ ...task, mode: 'unknown' }), /不支持的草稿类型/);
  assert.throws(() => revision.savedAgentDraft({ ...task, writingDraft: null }), /请先确认对应步骤并保存草稿/);
  assert.throws(
    () => revision.savedAgentDraft({ ...task, steps: [{ id: candidate.AGENT_DRAFT_STEPS.writing, status: 'ready' }] }),
    /请先确认对应步骤并保存草稿/,
  );
});

test('field selection refuses unknown, duplicate, empty and oversized lists', () => {
  assert.deepEqual(revision.validateAgentRevisionFields('writing', ['title']), ['title']);
  for (const fields of [['nope'], ['title', 'title'], [], Array.from({ length: 17 }, () => 'title'), 'title', [1]]) {
    assert.throws(() => revision.validateAgentRevisionFields('writing', fields), /请选择有效且不重复的修改字段/);
  }
});

test('only the selected fields move, and the audit follows the merged draft', () => {
  const task = savedWritingTask();
  const analysis = revision.buildAgentDraftRevision(task, {
    fields: ['title'],
    candidate: { title: '无偿献血预告', body: '这段不该被采纳' },
  });

  assert.deepEqual(analysis.changes, [{ name: 'title', before: '献血预告', after: '无偿献血预告' }]);
  assert.equal(analysis.draft.body, '本周三校医院');
  assert.equal(analysis.baseDraft.title, '献血预告');
  assert.equal(analysis.complete, true);
  assert.deepEqual(analysis.issues, {});
  assert.equal(task.writingDraft.title, '献血预告', 'the saved draft must not be mutated');

  const emptied = revision.buildAgentDraftRevision(task, { fields: ['body'], candidate: { body: '' } });
  assert.equal(emptied.complete, false);
  assert.equal(emptied.issues.body, '请填写推文正文');
});

test('a proposal is accepted only when it matches a fresh revision of the task', () => {
  const task = savedWritingTask();
  const analysis = revision.buildAgentDraftRevision(task, { fields: ['title'], candidate: { title: '无偿献血预告' } });
  const proposal = {
    id: 'R1',
    instruction: '标题更明确',
    createdAt: '2026-12-12T00:00:00.000Z',
    provider: 'mock',
    simulated: true,
    fields: ['title'],
    draft: analysis.draft,
    baseDraft: analysis.baseDraft,
  };

  const accepted = revision.validateAgentDraftRevisionProposal(task, proposal);
  assert.deepEqual(accepted, proposal);
  assert.notEqual(accepted, proposal, 'the caller must not share the validated object');

  assert.throws(() => revision.validateAgentDraftRevisionProposal(task, { ...proposal, simulated: false }), /格式不正确/);
  assert.throws(() => revision.validateAgentDraftRevisionProposal(task, { ...proposal, provider: 'deepseek' }), /格式不正确/);
  assert.throws(() => revision.validateAgentDraftRevisionProposal(task, { ...proposal, instruction: ' 未修剪 ' }), /格式不正确/);
  assert.throws(() => revision.validateAgentDraftRevisionProposal(task, { ...proposal, extra: 1 }), /格式不正确/);
  assert.throws(
    () => revision.validateAgentDraftRevisionProposal(task, { ...proposal, draft: { ...analysis.draft, body: '篡改' } }),
    /修改提案与当前已保存草稿不一致/,
  );
  assert.throws(
    () => revision.validateAgentDraftRevisionProposal(task, { ...proposal, baseDraft: { ...analysis.baseDraft, title: '另一个基线' } }),
    /修改提案与当前已保存草稿不一致/,
  );
});

test('preparing a revision rewinds a copy and leaves the task untouched', () => {
  let task = workflow.createAgentTask({ id: 'T1', mode: 'writing', brief: '写推文' });
  for (const step of workflow.AGENT_FLOWS.writing.steps) {
    task = workflow.stageAgentResult(task, { stepId: step.id, output: { title: 't', summary: 's', items: ['i'] } });
    task = workflow.confirmAgentStep(task, step.id);
  }
  task = { ...task, writingDraft: { title: '献血预告', body: '本周三校医院' } };

  const prepared = revision.prepareAgentDraftRevision(task, { fields: ['title'], instruction: '  标题更明确  ' });
  const index = workflow.AGENT_FLOWS.writing.steps.findIndex((step) => step.id === candidate.AGENT_DRAFT_STEPS.writing);

  assert.equal(prepared.steps[index].status, 'ready');
  assert.equal(prepared.steps[index].output.draft.title, '献血预告');
  assert.ok(prepared.steps.slice(index + 1).every((step) => step.status === 'pending' && step.output === null));
  assert.equal(prepared.status, 'awaiting_confirmation');
  assert.deepEqual(prepared.draftRevision, { fields: ['title'], instruction: '标题更明确' });

  assert.equal(task.steps[index].status, 'confirmed');
  assert.equal(task.draftRevision, undefined);
  assert.throws(() => revision.prepareAgentDraftRevision(task, { fields: ['title'], instruction: '   ' }), /2000 字/);
  assert.throws(() => revision.prepareAgentDraftRevision(task, { fields: ['title'], instruction: 'x'.repeat(2001) }), /2000 字/);
});