import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkflow} from '../lib/events/workflow.js';
import {createActivityLifecycleStore} from '../lib/events/activity-lifecycle-store.js';
import {BLOOD_SOURCE_TABLE} from '../lib/events/blood-source.js';
import {BLOOD_POINTS,BLOOD_SHIFTS} from '../lib/events/blood-roster.js';

test('recycling a generated blood week restores its prior end receipt across shifts and leaves the next week alone',async t=>{
 const state=createActivityLifecycleStore();
 t.after(()=>state.close());
 const source=['2030-01-07','2030-01-08','2030-01-14'].map((日期,i)=>({
  _id:`shift-${i}`,日期,点位:BLOOD_POINTS[0],活动时间:BLOOD_SHIFTS[0],周次:i<2?1:2
 }));
 const unexpectedWrite=()=>assert.fail('source rows must never be rewritten');
 const base={
  async listRows(table,_view,_order,_columns,start=0,limit=500){
   return structuredClone(table===BLOOD_SOURCE_TABLE?source.slice(start,start+limit):[]);
  },
  appendRow:unexpectedWrite,updateRow:unexpectedWrite,deleteRow:unexpectedWrite
 };
 const flow=createWorkflow(base,{
  now:()=>Date.parse('2030-01-01T00:00:00+08:00'),bloodSourceTable:BLOOD_SOURCE_TABLE,
  activityLifecycleStore:state,approvalRouting:{assertRegistrar:async()=>{}}
 });
 const read=async()=> (await flow.catalog()).events.sort((a,b)=>a['报名日期'].localeCompare(b['报名日期']));
 const statuses=async()=> (await read()).map(e=>e['状态']);
 const remove=async(id,mode)=>flow.removeWorkspace(id,{
  mode,requestId:`${mode}-blood-week-test`,reason:'合成活动',token:(await flow.workspaceRemoval(id,'owner')).token
 },'owner');
 const restoreBody=async(id,requestId)=>({requestId,token:(await flow.workspaceRestoration(id,'owner')).token});
 const [first,second,next]=await read();
 assert.deepEqual(await statuses(),['报名中','报名中','报名中']);
 await remove(first._id,'end');
 const prior=state.get('blood:2030-01-07');
 assert.equal(prior.action,'end');
 await remove(second._id,'recycle');
 assert.deepEqual(await statuses(),['已删除','已删除',next['状态']]);
 const undo=await restoreBody(first._id,'restore-blood-week-test');
 await flow.restoreWorkspace(first._id,undo,'owner');
 await flow.restoreWorkspace(first._id,undo,'owner');
 assert.deepEqual(state.get('blood:2030-01-07'),prior);
 assert.deepEqual(await statuses(),['已归档','已归档',next['状态']]);
 await flow.restoreWorkspace(second._id,await restoreBody(second._id,'reopen-blood-week-test'),'owner');
 assert.deepEqual(await statuses(),['报名中','报名中','报名中']);
 assert.equal(state.get('blood:2030-01-14'),null);
});
