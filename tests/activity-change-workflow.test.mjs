import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkflow, WF, workflowEventApproved, workflowApprovalHash } from '../lib/events/workflow.js';
import { projectWorkflowEvents } from '../lib/events/public-workflow.js';
import { createActivityChangeStore } from '../lib/events/activity-change-store.js';

async function fixture(t) {
  const store = createActivityChangeStore(':memory:'); t.after(() => store.close());
  const tables = Object.fromEntries(Object.values(WF).map(name => [name, []]));
  let sequence = 0;
  const state = { failedResponse: false, denyReviewer: false };
  const routing = {
    async assertRegistrar(_,actor){if(!['owner','manager','reviewer','super'].includes(actor))throw Object.assign(Error('无权管理'),{statusCode:403});},
    assign: async () => ({ category: '博爱中心', reviewerId: 'reviewer', reviewerIds: ['reviewer'] }),
    async assertReviewer(_, actor) {
      if (state.denyReviewer || !['reviewer', 'super'].includes(actor)) throw Object.assign(new Error('非审核人'), { statusCode: 403 });
      return { role: actor === 'super' ? 'super_admin' : 'platform_admin', reviewerId: actor };
    },
  };
  const base = {
    async listRows(name, _view, _order, _columns, start = 0, limit = 1000) { return structuredClone((tables[name] || []).slice(start, start + limit)); },
    async getMetadata() { return { tables: [] }; },
    async appendRow(name, values) { const row = { ...values, _id: `row-${++sequence}` }; tables[name].push(row); return { _id: row._id }; },
    async updateRow(name, id, patch) {
      Object.assign(tables[name].find(row => row._id === id), patch);
      if (state.failedResponse && patch['申请版本'] === '2') throw new Error('合成响应中断');
    },
  };
  const workflow = createWorkflow(base, { activityChangeStore: store, approvalRouting: routing });
  const created = await workflow.create({ name: '合成变更活动', center: '博爱中心', date: '2030-10-29', slot: '09:00-12:00',
    capacity: 5, serviceHours: 3, trainingHours: 0, travelHours: 0, location: '原地点', work: '合成引导', submit: true }, 'owner');
  await workflow.approve(created._id, 'reviewer'); await workflow.publish(created._id);
  const event = tables[WF.events][0];
  const submit = (patch = { 地点: '新地点' }) => workflow.activityChanges.submit(event._id, patch, { actor: 'owner', requestId: 'change-1' });
  const review = (extra = {}) => workflow.activityChanges.review('change-1', { actor: 'reviewer', version: 1, decision: 'approve', ...extra });
  return { workflow, store, tables, event, submit, review, state };
}
test('historical metadata changes allow current managers, retain ledgers and prohibit scheduling edits',async t=>{
 const f=await fixture(t);f.event['状态']='已结束';
 f.tables[WF.ledger].push({_id:'historical-hours',活动ID:f.event['活动ID'],服务时长:'3'});
 const ledger=structuredClone(f.tables[WF.ledger]),version=f.event['申请版本'];
 for(const actor of ['owner','manager','reviewer'])assert.equal((await f.workflow.activityChanges.context(f.event._id,actor)).canSubmit,true);
 await assert.rejects(f.workflow.activityChanges.context(f.event._id,'stranger'),{statusCode:403});
 await assert.rejects(f.submit({容量:'50'}),{statusCode:400});
 await f.submit({地点:'历史更正地点'});await f.review();
 assert.equal(f.event['地点'],'历史更正地点');assert.equal(f.event['状态'],'已结束');assert.equal(f.event['申请版本'],version);
 assert.deepEqual(f.tables[WF.ledger],ledger);assert.equal(f.store.get('change-1').proposal.actor,'owner');
});
test('historical tag and metadata corrections retain per-request actor and field differences',async t=>{
 const f=await fixture(t);f.event['状态']='已结束';
 const schedule=[f.event['报名日期'],f.event['报名时段'],f.event['容量']];
 await f.submit({活动名称:'补录名称',地点:'补录地点',工作内容:'补录工作',活动标签:'同伴教育'});await f.review();
 assert.equal(JSON.parse(f.event['报名页配置']).activityTag,'同伴教育');
 assert.equal(projectWorkflowEvents([f.event],[])[0]?.feedbackTemplate,'ihl');
 assert.deepEqual([f.event['报名日期'],f.event['报名时段'],f.event['容量']],schedule);
 const context=await f.workflow.activityChanges.context(f.event._id,'manager');assert.equal(context.history.length,1);
 assert.equal(context.history[0].proposal.actor,'owner');
 assert.deepEqual(context.history[0].proposal.changes.find(c=>c.field==='活动标签'),{field:'活动标签',before:'',after:'同伴教育'});
 await f.workflow.activityChanges.submit(f.event._id,{地点:'二次更正地点'},{actor:'manager',requestId:'change-2',expectedDigest:context.expectedDigest});
 await f.workflow.activityChanges.review('change-2',{actor:'reviewer',version:1,decision:'approve'});
 const history=(await f.workflow.activityChanges.context(f.event._id,'owner')).history;
 assert.equal(history.length,2);assert.equal(history[0].proposal.actor,'manager');assert.equal(history[1].proposal.actor,'owner');
 await assert.rejects(f.workflow.activityChanges.submit(f.event._id,{活动标签:'编造标签'},{actor:'owner',requestId:'bad-tag'}),{statusCode:400});
});
test('real workflow keeps the formal event unchanged until approval and signs the resulting revision', async t => {
  const f = await fixture(t), before = structuredClone(f.event);
  f.tables[WF.registrations].push({ _id: 'registration-1', 活动ID: f.event['活动ID'], 报名状态: '已确认', 学号: 'synthetic' });
  const registrations = structuredClone(f.tables[WF.registrations]);
  await f.submit(); assert.deepEqual(f.event, before);
  const result = await f.review();
  assert.equal(result.status, 'approved');
  assert.equal(f.event['地点'], '新地点');
  assert.equal(f.event['状态'], '报名中');
  assert.equal(f.event['活动ID'], before['活动ID']);
  assert.equal(f.event['申请版本'], '2');
  assert.equal(f.event['批准版本'], '2');
  assert.equal(workflowEventApproved(f.event), true);
  assert.deepEqual(f.tables[WF.registrations], registrations);
});

test('approved activity changes feed attendance evidence and whole-sheet review without losing identities', async t => {
  const f = await fixture(t);
  const registration = await f.workflow.register(f.event._id, { accountId: 'synthetic-member', studentId: '999990099',
    realName: '合成整合成员', email: '999990099@smail.nju.edu.cn', emailVerified: true });
  await f.workflow.confirm(registration._id);
  await f.submit(); await f.review();
  const { result } = (await f.workflow.attendanceBatch(f.event._id, [{ id: registration._id, hours: { serviceHours: 2 } }], 'owner')).results[0];
  assert.ok(result);
  assert.equal(result['报名行ID'], registration._id);
  await f.workflow.close(f.event._id);
  await f.workflow.submitHoursSheet(f.event._id, 0, 'owner');
  const approvedHash = f.event['批准摘要'];
  await assert.rejects(f.workflow.reviewHours(registration._id, 'owner', { serviceHours: 99, expectedDigest: result['核对摘要'] }), /已提交/);
  await f.workflow.approveHours(result._id, 'reviewer');
  const exported = await f.workflow.exportDraft(f.event._id);
  assert.equal(exported.rows[0]['具体工作地点'], '新地点');
  assert.equal(exported.rows[0]['服务时长'], 2);
  assert.equal(f.event['状态'], '进行中');
  await f.workflow.finish(f.event._id, 'reviewer');
  assert.equal(f.event['状态'], '已结束');
  assert.equal(f.event['批准摘要'], approvedHash);
  assert.equal(f.tables[WF.registrations][0]._id, registration._id);
});
test('authoritative reviewer permission is rechecked at review time', async t => {
  const f = await fixture(t); await f.submit(); f.state.denyReviewer = true;
  await assert.rejects(() => f.review(), /非审核人/);
  assert.equal(f.event['地点'], '原地点');
});
test('registration snapshots protect date and hour rules and capacity cannot undercut occupancy', async t => {
  const f = await fixture(t);
  f.tables[WF.registrations].push({ 活动ID: f.event['活动ID'], 报名状态: '已确认' }, { 活动ID: f.event['活动ID'], 报名状态: '待筛选' });
  await assert.rejects(() => f.submit({ 报名日期: '2030-10-30' }), /已有报名/);
  await assert.rejects(() => f.submit({ 服务时长: 4 }), /已有报名/);
  await assert.rejects(() => f.submit({ 容量: 1 }), /占位/);
});
test('new attendance evidence arriving after submission prevents approval', async t => {
  const f = await fixture(t); await f.submit();
  f.tables[WF.checkins].push({ 活动ID: f.event['活动ID'], 签到ID: 'synthetic' });
  await assert.rejects(() => f.review(), /已有签到/);
  assert.equal(f.store.get('change-1').status, 'pending');
});
test('formal configuration and receipt survive a lost response without a second revision', async t => {
  const f = await fixture(t); await f.submit(); f.state.failedResponse = true;
  await assert.rejects(() => f.review(), /响应中断/);
  assert.equal(workflowEventApproved(f.event), true);
  assert.equal(f.store.get('change-1').status, 'applying');
  assert.equal((await f.review({ version: 2 })).status, 'approved');
  assert.equal(f.event['申请版本'], '2');
});
test('formal edits after submission make the original request stale', async t => {
  const f = await fixture(t); await f.submit(); f.event['地点'] = '第三地点';
  f.event['批准摘要'] = workflowApprovalHash(f.event);
  await assert.rejects(() => f.review(), /已变化/);
  assert.equal(f.event['地点'], '第三地点');
});
test('return keeps the original signed event and allows a later corrected request', async t => {
  const f = await fixture(t), before = structuredClone(f.event); await f.submit();
  await f.review({ decision: 'return', reason: '请核对新地点' });
  assert.deepEqual(f.event, before);
  const next = await f.workflow.activityChanges.submit(f.event._id, { 地点: '已核对地点' }, { actor: 'owner', requestId: 'change-2' });
  assert.equal(next.status, 'pending');
});
test('non-owner reviewers cannot submit on behalf of an owner', async t => {
  const f = await fixture(t);
  await assert.rejects(() => f.workflow.activityChanges.submit(f.event._id, { 地点: '新地点' }, { actor: 'reviewer', requestId: 'change-1' }), /仅负责人/);
});
test('server preview includes any regenerated notice before the owner submits', async t => {
  const f = await fixture(t), context = await f.workflow.activityChanges.context(f.event._id, 'owner');
  const result = await f.workflow.activityChanges.preview(f.event._id, { 地点: '新地点' }, { actor: 'owner', expectedDigest: context.expectedDigest });
  assert.ok(result.changes.some(change => change.field === '通知草稿' && change.after.includes('新地点')));
  assert.equal(f.event['地点'], '原地点');
  assert.equal(f.store.active(f.event['活动ID']), null);
});


test('approved feedback template configuration is projected to the public activity form', async t => {
 const f=await fixture(t);f.event['状态']='已结束';
 await assert.rejects(f.submit({活动反馈模板:'arbitrary'}),{statusCode:400});
 await f.submit({活动反馈模板:'short-summary'});
 assert.equal(projectWorkflowEvents([f.event],[])[0]?.feedbackTemplate,undefined);
 await f.review();
 assert.equal(projectWorkflowEvents([f.event],[])[0]?.feedbackTemplate,'short-summary');
 const context=await f.workflow.activityChanges.context(f.event._id,'owner');
 assert.equal(context.event['活动反馈模板'],'short-summary');
});
