import {createActivityLifecycleStore} from '../lib/events/activity-lifecycle-store.js';
import {createWorkspaceApprovalRouting} from '../lib/events/workspace-approval-routing.js';
import {BLOOD_POINTS, BLOOD_SHIFTS} from '../lib/events/blood-roster.js';
import {BLOOD_SOURCE_TABLE} from '../lib/events/blood-source.js';
import {createWorkflow,WF} from '../lib/events/workflow.js';
import {workflowRoutes} from '../lib/events/workflow-api.js';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const NOW=Date.parse('2026-10-06T00:00:00+08:00');
const row=(id,overrides={})=>({_id:id,日期:'2026-10-12T00:00:00+08:00',点位:BLOOD_POINTS[0],活动时间:BLOOD_SHIFTS[0],周次:46,...overrides});
const account=n=>({accountId:`stop-user-${n}`,studentId:`99999000${n}`,realName:`合成同学${n}`,email:`99999000${n}@smail.nju.edu.cn`,emailVerified:true});
const routing=createWorkspaceApprovalRouting({getRoster:async()=>({complete:true,rows:[{accountId:'admin',region:'nanjing',role:'global',active:true,categories:[]}]})});

function fixture(options={}){
 let n=0;const writes=[];
 const tables=Object.fromEntries(Object.values(WF).map(t=>[t,[]]));
 tables[BLOOD_SOURCE_TABLE]=[
  row('s1'),
  row('s2',{点位:BLOOD_POINTS[1]}),
  row('s3',{日期:'2026-10-13T00:00:00+08:00',活动时间:BLOOD_SHIFTS[1]}),
 ];
 const base={
  async listRows(t,_v,_o,_c,s=0,l=500){return structuredClone((tables[t]||[]).slice(s,s+l));},
  async appendRow(t,r){writes.push(t);const saved={...r,_id:`test-${++n}`};tables[t].push(saved);return {_id:saved._id};},
  async updateRow(t,id,patch){writes.push(t);Object.assign(tables[t].find(r=>r._id===id),patch);},
 };
 return {tables,base,writes,w:createWorkflow(base,{now:()=>NOW,...options,bloodSourceTable:BLOOD_SOURCE_TABLE})};
}

const sessions=async w=>{
 const events=(await w.read()).events;
 return {
  s1:events.find(e=>e['地点']===BLOOD_POINTS[0]&&e['报名日期']==='2026-10-12'),
  s2:events.find(e=>e['地点']===BLOOD_POINTS[1]),
  s3:events.find(e=>e['报名日期']==='2026-10-13'),
 };
};

test('platform stop hits only selected sessions and leaves the source table untouched',async()=>{
 const store=createActivityLifecycleStore();
 const f=fixture({activityLifecycleStore:store,approvalRouting:routing});
 const {s1,s2,s3}=await sessions(f.w);
 const r1=await f.w.register(s1._id,account(1));
 const r2=await f.w.register(s2._id,account(2));
 await f.w.confirm(r2._id);
 const r3=await f.w.register(s3._id,account(3));
 const sourceBefore=structuredClone(f.tables[BLOOD_SOURCE_TABLE]);
 const result=await f.w.stop(s1._id,'合成车辆调度',{ids:[s1._id,s2._id],actor:'admin'});
 assert.equal(result.count,2);assert.deepEqual(result.ids,[s1._id,s2._id]);assert.equal(result.scope,'selection');
 const events=(await f.w.read()).events;
 const stopped=events.filter(e=>[s1._id,s2._id].includes(e._id));
 assert.ok(stopped.every(e=>e['状态']==='停点'&&e['停点说明']==='合成车辆调度'));
 assert.ok(stopped.every(e=>JSON.parse(e['报名页配置']).stopPoint.reason==='合成车辆调度'));
 const untouched=events.find(e=>e._id===s3._id);
 assert.equal(untouched['状态'],'报名中');assert.equal(untouched['停点说明']||'','');
 assert.deepEqual(f.tables[BLOOD_SOURCE_TABLE],sourceBefore);
 assert.deepEqual(f.tables[WF.registrations].map(r=>r['报名状态']),['待筛选','已确认','待筛选']);
 assert.ok(r1&&r3);
 store.close();
});

test('stopped session blocks new bookings but its registrant can still leave',async()=>{
 const f=fixture({mode:'production',activityLifecycleStore:createActivityLifecycleStore(),approvalRouting:routing});
 f.base.getMetadata=async()=>({tables:[{name:BLOOD_SOURCE_TABLE,columns:['网站报名ID','网站账号ID'].map(name=>({name,type:'text'}))}]});
 f.base.getRow=async(table,id)=>structuredClone(f.tables[table].find(r=>r._id===id));
 const {s1,s3}=await sessions(f.w);
 const registration=await f.w.register(s1._id,account(1));
 await f.w.stop(s1._id,'合成临时停点',{actor:'admin'});
 await assert.rejects(f.w.register(s1._id,account(9)),{statusCode:409});
 await f.w.register(s3._id,account(3));
 const leave=await f.w.requestLeave(registration['报名ID'],account(1),'合成停点后请假');
 assert.equal(leave.autoApproved,true);
 assert.equal(f.tables[WF.registrations][0]['报名状态'],'已请假');
 assert.equal(f.tables[BLOOD_SOURCE_TABLE][0]['报名结果'],'可报名');
});

test('resume clears only the selected sessions and reopens booking',async()=>{
 const f=fixture({activityLifecycleStore:createActivityLifecycleStore(),approvalRouting:routing});
 const {s1,s2}=await sessions(f.w);
 await f.w.stop(s1._id,'合成停点',{ids:[s1._id,s2._id],actor:'admin'});
 const resumed=await f.w.resumeStop(s1._id,{ids:[s1._id],actor:'admin'});
 assert.equal(resumed.count,1);
 const events=(await f.w.read()).events;
 assert.equal(events.find(e=>e._id===s1._id)['状态'],'报名中');
 assert.equal(events.find(e=>e._id===s2._id)['状态'],'停点');
 await f.w.register(s1._id,account(1));
 await assert.rejects(f.w.register(s2._id,account(2)),{statusCode:409});
});

test('stop decision survives restart and isn\'t cleared by new source rows',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'blood-stop-'));const file=join(dir,'lifecycle.sqlite');
 let store=createActivityLifecycleStore(file);t.after(async()=>{store.close();await rm(dir,{recursive:true,force:true});});
 const f=fixture({activityLifecycleStore:store,approvalRouting:routing});
 const {s1,s2}=await sessions(f.w);
 await f.w.stop(s1._id,'合成持久停点',{actor:'admin'});
 store.close();store=createActivityLifecycleStore(file);
 const restarted=createWorkflow(f.base,{now:()=>NOW,activityLifecycleStore:store,approvalRouting:routing,bloodSourceTable:BLOOD_SOURCE_TABLE});
 f.tables[BLOOD_SOURCE_TABLE].push(row('extra',{日期:'2026-10-14T00:00:00+08:00'}));
 const events=(await restarted.read()).events;
 assert.equal(events.find(e=>e._id===s1._id)['状态'],'停点');
 assert.equal(events.find(e=>e._id===s2._id)['状态'],'报名中');
 assert.equal(events.find(e=>e['报名日期']==='2026-10-14')['状态'],'报名中');
});

test('stop scope rejects cross-week, duplicate, empty and ended selections',async()=>{
 const f=fixture({activityLifecycleStore:createActivityLifecycleStore(),approvalRouting:routing});
 const {s1}=await sessions(f.w);
 f.tables[BLOOD_SOURCE_TABLE].push(row('next-week',{日期:'2026-10-19T00:00:00+08:00',周次:47}));
 const other=(await f.w.read()).events.find(e=>e['报名日期']==='2026-10-19');
 await assert.rejects(f.w.stop(s1._id,'合成',{ids:[s1._id,other._id],actor:'admin'}),{statusCode:409});
 await assert.rejects(f.w.stop(s1._id,'合成',{ids:[s1._id,s1._id],actor:'admin'}),{statusCode:400});
 await assert.rejects(f.w.stop(s1._id,'合成',{ids:[],actor:'admin'}),{statusCode:400});
 await assert.rejects(f.w.stop(s1._id,'合成',{ids:['missing'],actor:'admin'}),{statusCode:409});
 await assert.rejects(f.w.stop(s1._id,'', {actor:'admin'}),/停点原因/);
 const ended=fixture({activityLifecycleStore:createActivityLifecycleStore(),approvalRouting:routing,now:()=>Date.parse('2026-10-20T00:00:00+08:00')});
 const past=await sessions(ended.w);
 await assert.rejects(ended.w.stop(past.s1._id,'合成',{actor:'admin'}),{statusCode:409});
});

test('stop fails closed without authority and rejects ordinary accounts',async()=>{
 const missing=fixture({activityLifecycleStore:createActivityLifecycleStore()});
 const id=(await missing.w.read()).events[0]._id;
 await assert.rejects(missing.w.stop(id,'合成',{actor:'admin'}),{statusCode:503});
 const f=fixture({activityLifecycleStore:createActivityLifecycleStore(),approvalRouting:routing});
 const target=(await f.w.read()).events[0]._id;
 await assert.rejects(f.w.stop(target,'合成',{actor:'ordinary-user'}),{statusCode:403});
 await assert.rejects(f.w.resumeStop(target,{actor:'ordinary-user'}),{statusCode:403});
});

test('stop endpoint notifies only the selected sessions registrants',async()=>{
 const f=fixture({activityLifecycleStore:createActivityLifecycleStore(),approvalRouting:routing});
 const {s1,s2,s3}=await sessions(f.w);
 await f.w.register(s1._id,account(1));
 const second=await f.w.register(s2._id,account(2));
 await f.w.confirm(second._id);
 await f.w.register(s3._id,account(3));
 const sent=[];
 const ctx={
  requireConsoleAccess:()=>({username:'admin',role:'super_admin'}),
  requireCsrf:()=>true,
  actor:()=>'admin',
  json:(_res,status,body)=>({status,...body}),
  audit:async()=>{},
  readJson:async()=>({reason:'合成车辆调度',ids:[s1._id,s2._id]}),
  getWorkflow:async()=>f.w,
  sendStopMail:async mail=>{sent.push(mail);return {ok:true};},
 };
 const url=new URL(`http://synthetic/api/volunteer/workflow/events/${s1._id}/stop`);
 const response=await workflowRoutes({method:'POST',headers:{}},{},url,ctx);
 assert.equal(response.status,200);
 assert.equal(response.result.notified.sent,2);
 assert.equal(response.result.notified.total,2);
 assert.equal(response.result.notified.sessions,2);
 assert.equal(sent.length,2);
 assert.ok(sent.every(mail=>mail.kind==='workflow-stop'));
 assert.deepEqual(sent.map(mail=>mail.to).sort(),['999990001@smail.nju.edu.cn','999990002@smail.nju.edu.cn']);
 assert.ok(sent.every(mail=>mail.text.includes('其他班次不受影响')));
 assert.ok(sent.every(mail=>!mail.text.includes('2026-10-13')));
 // 同一次停点重试不重复发信：幂等键含停点时刻，这里校验键确实带上了时刻。
 assert.ok(sent.every(mail=>/stop:BS-[a-f0-9]{24}:test-\d+:\d{4}-/.test(mail.idempotencyKey)));
 const resume=await workflowRoutes({method:'POST',headers:{}},{},new URL(`http://synthetic/api/volunteer/workflow/events/${s1._id}/resume-stop`),{...ctx,readJson:async()=>({ids:[s1._id]})});
 assert.equal(resume.status,200);assert.equal(resume.result.count,1);
});
test('resume also restores source-table stopped rows and keeps occupied identities',async()=>{
 const store=createActivityLifecycleStore();
 const f=fixture({activityLifecycleStore:store,approvalRouting:routing});
 f.base.getRow=async(table,id)=>structuredClone(f.tables[table].find(r=>r._id===id));
 const {s1,s2,s3}=await sessions(f.w);
 f.tables[BLOOD_SOURCE_TABLE][0].报名结果='停点';
 f.tables[BLOOD_SOURCE_TABLE][1].报名结果='已停点';
 f.tables[BLOOD_SOURCE_TABLE][1].网站报名ID='code-1';
 f.tables[BLOOD_SOURCE_TABLE][1].网站账号ID='stop-user-1';
 const result=await f.w.resumeStop(s1._id,{ids:[s1._id,s2._id],actor:'admin'});
 assert.equal(result.restoredSourceRows,2);
 assert.equal(f.tables[BLOOD_SOURCE_TABLE][0].报名结果,'可报名');
 assert.equal(f.tables[BLOOD_SOURCE_TABLE][1].报名结果,'可报名');
 assert.equal(f.tables[BLOOD_SOURCE_TABLE][1].网站报名ID,'code-1');
 const events=(await f.w.read()).events;
 for(const id of [s1._id,s2._id,s3._id])assert.equal(events.find(e=>e._id===id)['状态'],'报名中');
 store.close();
});
