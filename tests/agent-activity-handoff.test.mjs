import test from 'node:test';
import assert from 'node:assert/strict';
import { agentWorkspaceHandoff as sharedHandoff } from '../packages/shared/src/activity-workspace.js';
import { agentActivityHandoff, agentWorkspaceHandoff } from '../public/app/shared/agent-activity-handoff.js';

function task() {
  return {
    mode: 'activity',
    steps: [{ id: 'configuration', status: 'confirmed' }],
    activityDraft: {
      name: '合成活动',
      category: '急救培训',
      center: '',
      region: '南京活动',
      date: '2026-11-01',
      startTime: '09:00',
      endTime: '11:00',
      location: '合成地点',
      position: '',
      content: '合成内容',
      work: '合成工作',
      capacity: 20,
      registrationLimit: 30,
      trainingHours: 0,
      travelHours: 0,
    },
  };
}

test('confirmed saved configurations produce independent form seeds', () => {
  const source = task();
  const seed = agentActivityHandoff(source);

  assert.equal(seed.name, '合成活动');
  assert.equal(seed.serviceHours, 2);

  seed.name = '修改副本';
  assert.equal(source.activityDraft.name, '合成活动');
});

test('wrong modes, unconfirmed steps and missing configurations are rejected', () => {
  assert.throws(() => agentActivityHandoff({
    ...task(),
    mode: 'writing',
  }));

  assert.throws(() => agentActivityHandoff({
    ...task(),
    steps: [{ id: 'configuration', status: 'ready' }],
  }));

  assert.throws(() => agentActivityHandoff({
    ...task(),
    activityDraft: null,
  }));
});

test('invalid saved configurations cannot be handed over', () => {
  const source = task();
  source.activityDraft.date = '2026-02-30';
  assert.throws(() => agentActivityHandoff(source));
});

test('handoff excludes approval instructions and owner assignments', () => {
  const source = task();
  source.activityDraft.submit = true;
  source.activityDraft.coOwners = ['another-admin'];

  const seed = agentActivityHandoff(source);

  assert.equal(Object.hasOwn(seed, 'submit'), false);
  assert.equal(Object.hasOwn(seed, 'coOwners'), false);
});

test('workspace reads the shared handoff without assigning reviewers or widening the scope', () => {
  assert.equal(sharedHandoff, agentWorkspaceHandoff);
  const source = task();
  Object.assign(source.activityDraft, { projectOwnerId: 'other', reviewerIds: ['other'], special: { type: 'schedule' } });
  const { content, checkLimit } = sharedHandoff(source);
  assert.equal(content.region, 'nanjing');
  assert.equal(content.category, '');
  assert.equal(content.description, '合成内容');
  assert.equal(content.date, content.endDate);
  assert.equal(content.start, '09:00');
  assert.equal(content.end, '11:00');
  assert.equal(content.bookingMode, 'unified');
  assert.equal(content.flexibleCapacity, '10');
  assert.equal(content.trainingHours, '0');
  assert.equal(content.travelHours, '0');
  assert.equal(checkLimit, false);
  assert.equal(content.responsibleId, '');
  for (const key of ['reviewerIds','special','projectOwnerId']) assert.ok(!Object.hasOwn(content, key));
});

test('a saved conversation keeps a named post and flags unsupported limits for review', () => {
  const source = { ...task(), taskType: 'conversation', status: 'result_ready' };
  Object.assign(source.activityDraft, { region: '苏州活动', center: '生命中心', position: '培训岗', registrationLimit: 31 });
  const { content, checkLimit, limit } = sharedHandoff(source);
  assert.equal(content.category, '生命中心');
  assert.equal(content.region, 'suzhou');
  assert.equal(content.bookingMode, 'grouped');
  assert.equal(content.positions.length, 1);
  const row = content.positions[0];
  assert.equal(row.name, '培训岗');
  assert.equal(row.capacity, '20');
  assert.equal(row.location, '合成地点');
  assert.equal(row.serviceHours, '2');
  assert.equal(row.flexibleCapacity, '');
  assert.equal(limit, 31);
  assert.equal(checkLimit, true);
  assert.throws(() => sharedHandoff({ ...source, status: 'ready' }), /尚无已保存/);
  assert.throws(() => sharedHandoff({ ...source, activityDraft: null }), /尚无已保存/);
});