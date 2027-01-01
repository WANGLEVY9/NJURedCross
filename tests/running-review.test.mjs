import test from 'node:test';
import assert from 'node:assert/strict';
import {createFinalHours} from '../lib/events/final-hours.js';
import {createRunningReview,runningLedgerEntries,isRunningLedgerRow,runningSourceDigest,currentSourceDigest,recomputeSourceDigest,isV2SourceDigest,isWorkspaceHoursRow} from '../lib/events/running-review.js';
import {workflowConfig} from '../lib/events/blood-roster.js';
import {createHash} from 'node:crypto';
import {parseRunningFile,matchRunningImport} from '../lib/events/running-import.js';
import {workflowApprovalHash,workflowEventApproved} from '../lib/events/workflow.js';
import {createMutationQueue} from '../lib/events/safety.js';
import {createWorkspaceApprovalRouting} from '../lib/events/workspace-approval-routing.js';
import {workspaceStage} from '../public/app/shared/activity-workspace.js';
import {createActivityLifecycleStore} from '../lib/events/activity-lifecycle-store.js';
import {readHoursConfig} from '../lib/events/hours-config-state.js';
const config=()=>({workspaceSubmission:{origin:true},region:'苏州活动',center:'生命中心',approval:{mode:'workspace-regional',region:'suzhou',category:'生命中心',version:'1'}});
function fixture(stateStore){
 const event={_id:'parent',活动ID:'parent-code',状态:'进行中',申请版本:'1',批准版本:'1',负责人账号ID:'director',活动地区:'苏州地区',组织类别:'生命中心',报名页配置:JSON.stringify(config())};
 event['批准摘要']=workflowApprovalHash(event);
 const data={events:[event],registrations:[{_id:'one',活动ID:'parent-code',账号ID:'account-one',姓名:'合成甲',学号:'20300001',报名状态:'已确认',签到照片ID:'synthetic-photo'}],checkins:[],ledger:[]};
 const roster={complete:true,rows:[{accountId:'director',role:'director',region:'suzhou',categories:['生命中心'],active:true},{accountId:'other',role:'director',region:'suzhou',categories:['生命中心'],active:true},{accountId:'chair',role:'presidium',region:'suzhou',categories:[],active:true},{accountId:'nj-chair',role:'presidium',region:'nanjing',categories:[],active:true}]};
 const routing=createWorkspaceApprovalRouting({getRoster:async()=>structuredClone(roster)});let writes=0,lost=false,sequence=0;
 const update=async(table,row,patch)=>{writes++;const target=table==='events'?data.events.find(item=>item._id===row._id)||row:data.ledger.find(item=>item._id===row._id)||row;Object.assign(target,patch);if(target!==row)Object.assign(row,patch);if(lost){lost=false;throw Error('lost response');}};
 const append=async(table,row)=>{writes++;const saved={...row,_id:`row-${++sequence}`};if(table==='ledger')data.ledger.push(saved);return saved;};
 const updateRows=async(table,rows,patchOf)=>{for(const row of rows){writes++;const patch=patchOf(row),target=data.ledger.find(item=>item._id===row._id)||row;Object.assign(target,patch);Object.assign(row,patch);}};
 const appendRows=async(table,rows)=>{const saved=rows.map(row=>{writes++;const item={...row,_id:`row-${++sequence}`};if(table==='ledger')data.ledger.push(item);return item;});return saved;};
 const review=createRunningReview({stateStore,read:async()=>structuredClone(data),write:createMutationQueue(),WF:{events:'events',ledger:'ledger'},update,append,appendRows,updateRows,approved:workflowEventApproved,authorize:(row,actor)=>routing.assertHoursRecorder(row,actor),secret:'synthetic-review-secret',now:()=>123456});
 const item={id:'one',serviceHours:2,trainingHours:0,travelHours:0,decision:'pass',reason:'',evidenceChecked:true};
 return {review,data,event,roster,item,storage:{read:async()=>structuredClone(data),write:createMutationQueue(),update,append,appendRows,updateRows,WF:{events:'events',ledger:'ledger'},approved:workflowEventApproved,authorizeRead:routing.assertRegistrar,authorizeReview:routing.assertHoursReviewer,recipient:routing.hoursRecipient},writes:()=>writes,lose:()=>{lost=true;}};
}
test('review state overflows preserve approval, initial reopening, final edits and archive guards',async()=>{
 const store=createActivityLifecycleStore(),f=fixture(store);
 try{
  Object.assign(f.event,{地点:'合成场地',工作内容:'合成服务',报名日期:'2030-01-01',报名时段:'09:00-11:00'});
  Object.assign(f.roster.rows[0],{email:'synthetic@example.test',emailVerified:true});
  const c=JSON.parse(f.event['报名页配置']);c.description='文'.repeat(9680-JSON.stringify(c).length);f.event['报名页配置']=JSON.stringify(c);f.event['批准摘要']=workflowApprovalHash(f.event);
  let state=await f.review.runningReview('parent','director');await f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director');state=await f.review.runningReview('parent','director');let proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'director');await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
  assert.ok(JSON.parse(f.event['报名页配置']).runningReview.stateRef);assert.equal(workflowApprovalHash(f.event),f.event['批准摘要']);
  const submitted=readHoursConfig(f.event,store).runningReview;assert.match(submitted.sourceDigest,/^v3:[0-9a-f]{64}$/);assert.equal(submitted.previewToken,proof.previewToken);
  await f.review.reopenRunningReview('parent',{reason:'合成纸质名单核对'},'director');state=await f.review.runningReview('parent','director');assert.equal(state.canRecord,true);assert.equal(state.entries[0].decision,'pass');
  proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'director');await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
  const final=createFinalHours({...f.storage,stateStore:store,now:()=>123456});let sheet=await final.finalHours('parent','chair');await final.saveFinalHours('parent',{token:sheet.token,items:[{id:'one',serviceHours:4,remark:'保留合成终审修改'}]},'chair');
  await f.review.reopenRunningReview('parent',{reason:'核对遗漏岗位'},'director');state=await f.review.runningReview('parent','director');proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'director');await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
  sheet=await final.finalHours('parent','chair');assert.equal(sheet.rows[0].serviceHours,4);assert.equal(sheet.rows[0].remark,'保留合成终审修改');await final.exportFinalHours('parent',{token:sheet.token},'chair');
  assert.ok(f.event['报名页配置'].length<=10000);assert.equal(JSON.parse(f.event['报名页配置']).description,c.description);assert.equal(workflowApprovalHash(f.event),f.event['批准摘要']);
  await assert.rejects(f.review.reopenRunningReview('parent',{reason:'不能重开已归档'},'director'),{statusCode:409});
  const raw=JSON.parse(f.event['报名页配置']);if(raw.finalHours.stateRef){assert.throws(()=>readHoursConfig({...f.event,_id:'foreign'},store),{statusCode:503});assert.throws(()=>readHoursConfig(f.event),{statusCode:503});}
 }finally{store.close();}
});

test('first review requires current ownership or trusted global authority; final role alone is insufficient',async()=>{
 const f=fixture(),before=await f.review.runningReview('parent','director');assert.equal(before.canRecord,true);
 f.roster.rows.push({accountId:'super',role:'global',region:'suzhou',categories:[],active:true});
 assert.equal((await f.review.runningReview('parent','super')).canRecord,true);
 for(const actor of ['other','chair','nj-chair']){assert.equal((await f.review.runningReview('parent',actor)).canRecord,false);await assert.rejects(f.review.saveRunningReview('parent',{token:before.token,items:[f.item]},actor),{statusCode:403});}
 f.roster.rows[0].active=false;await assert.rejects(f.review.saveRunningReview('parent',{token:before.token,items:[f.item]},'director'),{statusCode:403});assert.equal(f.writes(),0);
});
test('project-wide first review opens when any session is owned, and states the refusal reason',async()=>{
 const f=fixture(),c=JSON.parse(f.event['报名页配置']);
 c.ordinary={groupId:'synthetic-week'};c.bookingMode='grouped';c.positionPlan={groupId:'synthetic-week'};
 f.event['报名页配置']=JSON.stringify(c);f.event['批准摘要']=workflowApprovalHash(f.event);
 // 第二场次换负责人：逐场次取交集会让整份初审无人可交。
 const peer={...f.event,_id:'peer',活动ID:'peer-code',负责人账号ID:'other',报名页配置:JSON.stringify({...c,bookingMode:'unified',parentActivityId:'parent-code'})};
 peer['批准摘要']=workflowApprovalHash(peer);f.data.events.push(peer);
 f.roster.rows.push({accountId:'stranger',role:'director',region:'suzhou',categories:['生命中心'],active:true});
 assert.equal((await f.review.runningReview('parent','director')).canRecord,true);
 assert.equal((await f.review.runningReview('parent','other')).canRecord,true);
 const denied=await f.review.runningReview('parent','stranger');
 assert.equal(denied.canRecord,false);
 assert.match(denied.canRecordReason,/负责人或超级管理员/);
 f.data.registrations[0]['活动ID']='peer-code';delete f.data.registrations[0]['签到照片ID'];
 for(const actor of ['chair','stranger'])await assert.rejects(f.review.previewRunningReview('parent',{token:denied.token,items:[f.item]},actor),{statusCode:403});
 const state=await f.review.runningReview('parent','other');
 await f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,evidenceChecked:false}]},'other');
 const saved=await f.review.runningReview('parent','other'),proof=await f.review.previewRunningReview('parent',{token:saved.token,items:saved.entries},'other');
 const submission={token:proof.token,items:proof.items,previewToken:proof.previewToken};
 await f.review.submitRunningReview('parent',submission,'other');
 f.data.ledger.reverse();
 assert.deepEqual(await f.review.submitRunningReview('parent',submission,'other'),{submitted:true});
 f.roster.rows.find(row=>row.accountId==='other').active=false;
 await assert.rejects(f.review.submitRunningReview('parent',submission,'other'),{statusCode:403});
 assert.equal(f.data.checkins.length,0);

 await assert.rejects(f.review.saveRunningReview('parent',{token:denied.token,items:[f.item]},'stranger'),{statusCode:403});
});
test('draft lands on isolated ledger rows instead of the 10000-char activity config',async()=>{
 const f=fixture(),before=await f.review.runningReview('parent','director');await f.review.saveRunningReview('parent',{token:before.token,items:[{...f.item,decision:'fail',reason:'未按要求完成',evidenceChecked:false}]},'director');
 const state=await f.review.runningReview('parent','director');assert.equal(state.entries[0].decision,'fail');assert.equal(f.data.checkins.length,0);
 const rows=f.data.ledger.filter(isRunningLedgerRow);
 assert.equal(rows.length,1);assert.equal(rows[0]['状态'],'草稿');assert.equal(rows[0]['幂等键'],'RUNNING:one');
 // 配置里不再保存逐人明细，只留流程状态，因此不会再撞上文本列上限。
 assert.equal(JSON.parse(f.event['报名页配置']).runningReview.entries,undefined);
 assert.equal(JSON.parse(f.event['报名页配置']).runningReview.entryCount,1);
 assert.equal(workflowEventApproved(f.event),true);assert.equal(workspaceStage(f.event),'进行中');
 await assert.rejects(f.review.saveRunningReview('parent',{token:before.token,items:[f.item]},'director'),{statusCode:409});
});
test('all records and fresh preview are mandatory; changes invalidate preview and submission is retry-safe',async()=>{
 const f=fixture(),state=await f.review.runningReview('parent','director'),body={token:state.token,items:[f.item]};
 await assert.rejects(f.review.submitRunningReview('parent',body,'director'),{statusCode:409});
 await assert.rejects(f.review.previewRunningReview('parent',{...body,items:[{...f.item,decision:''}]},'director'),{statusCode:409});
 const proof=await f.review.previewRunningReview('parent',body,'director');f.data.registrations[0]['签到照片ID']='changed-photo';
 await assert.rejects(f.review.submitRunningReview('parent',{...body,previewToken:proof.previewToken},'director'),{statusCode:409});
 const fresh=await f.review.runningReview('parent','director'),next=await f.review.previewRunningReview('parent',{...body,token:fresh.token},'director'),submit={token:next.token,items:next.items,previewToken:next.previewToken};f.lose();
 await assert.rejects(f.review.submitRunningReview('parent',submit,'director'),/lost response/);assert.deepEqual(await f.review.submitRunningReview('parent',submit,'director'),{submitted:true});
 assert.equal(workspaceStage(f.event),'时长审核');assert.equal(workflowEventApproved(f.event),true);
 // 提交后明细行转入「待批准」，供终审环节读取；不会进入已批准汇总。
 assert.equal(f.data.ledger.filter(isRunningLedgerRow).length,1);
 assert.equal(f.data.ledger.find(isRunningLedgerRow)['状态'],'待批准');
 await assert.rejects(f.review.saveRunningReview('parent',{token:fresh.token,items:[f.item]},'director'),{statusCode:409});
});
test('attendance is optional while reasons, identities and complete review remain enforced',async()=>{
 const f=fixture();delete f.data.registrations[0]['签到照片ID'];let state=await f.review.runningReview('parent','director');
 const preview=await f.review.previewRunningReview('parent',{token:state.token,items:[{...f.item,evidenceChecked:false}]},'director');assert.equal(preview.items[0].decision,'pass');assert.equal(f.data.checkins.length,0);
 await assert.rejects(f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,decision:'fail',reason:''}]},'director'),{statusCode:400});
 await assert.rejects(f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,id:'foreign'}]},'director'),{statusCode:409});
 f.data.registrations.push({...f.data.registrations[0],_id:'two'});state=await f.review.runningReview('parent','director');await assert.rejects(f.review.previewRunningReview('parent',{token:state.token,items:[{...f.item,decision:'fail',reason:'未参加'}]},'director'),{statusCode:409});
});
test('attendance changes clear saved decisions and no empty submission is accepted',async()=>{
 const f=fixture(),state=await f.review.runningReview('parent','director');await f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director');
 assert.equal((await f.review.runningReview('parent','director')).entries[0].decision,'pass');f.data.registrations[0]['签到照片ID']='different-photo';
 const changed=await f.review.runningReview('parent','director');assert.equal(changed.entries[0].decision,'');assert.equal(changed.entries[0].evidenceChecked,false);assert.equal(changed.entries[0].sourceDigest,undefined);
 f.data.registrations=[];const empty=await f.review.runningReview('parent','director');await assert.rejects(f.review.previewRunningReview('parent',{token:empty.token,items:[]},'director'),/没有可提交/);
});

test('optional attendance links retain safe web addresses and reject executable or credential-bearing links',async()=>{
 const f=fixture(),state=await f.review.runningReview('parent','director');
 for(const attendanceUrl of ['javascript:alert(1)','data:text/html,test','https://user:secret@example.test/photo'])await assert.rejects(f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,attendanceUrl}]},'director'),{statusCode:400});
 await f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,attendanceUrl:'https://example.test/attendance',evidenceChecked:false}]},'director');
 assert.equal((await f.review.runningReview('parent','director')).entries[0].attendanceUrl,'https://example.test/attendance');
});

test('running grouped projects keep detail and review available after contact updates without reapproval',async()=>{
 const f=fixture(),c=JSON.parse(f.event['报名页配置']);
 c.ordinary={groupId:'synthetic-running-project'};c.bookingMode='grouped';c.positionPlan={groupId:'synthetic-running-project'};
 f.event['报名页配置']=JSON.stringify(c);f.event['批准摘要']=workflowApprovalHash(f.event);
 const child={...f.event,_id:'child',活动ID:'child-code',报名页配置:JSON.stringify({...c,bookingMode:'unified',parentActivityId:'parent-code',positionPlan:undefined})};
 child['批准摘要']=workflowApprovalHash(child);f.data.events.push(child);f.data.registrations[0]['活动ID']='child-code';
 for(const row of f.data.events)row['报名页配置']=JSON.stringify({...JSON.parse(row['报名页配置']),registrationContact:{qqGroup:'123456789',notes:'合成联系人变更'}});
 const state=await f.review.runningReview('parent','director');assert.equal(state.canRecord,true);
 await f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director');
 assert.equal((await f.review.runningReview('parent','director')).entries[0].decision,'pass');
 child['状态']='报名中';await assert.rejects(f.review.runningReview('parent','director'),{statusCode:409});
 child['状态']='进行中';child['容量']='999';await assert.rejects(f.review.runningReview('parent','director'),{statusCode:409});
});

test('only retired, empty child positions outside a completed plan can leave the hours scope',async()=>{
 const f=fixture(),groupId='edited-project';
 const parent={...config(),bookingMode:'grouped',positionPlan:{groupId,complete:true,eventIds:['active']}};
 function configure(row,c){row['报名页配置']=JSON.stringify(c);row['批准摘要']=workflowApprovalHash(row);}
 configure(f.event,parent);
 const job=(id,status,owner)=>{
  const row={...f.event,_id:id,活动ID:id,岗位:id,状态:status,负责人账号ID:owner};
  configure(row,{...config(),ordinary:{groupId},parentActivityId:f.event['活动ID']});
  return row;
 };
 const active=job('active','进行中','director'),retired=job('retired','已归档','other');
 f.data.events.push(active,retired,job('former','已结束','director'));
 f.data.registrations[0]['活动ID']='active';
 const read=()=>f.review.runningReview('parent','director');
 assert.equal((await read()).canRecord,true);
 assert.equal((await f.review.runningReview('parent','other')).canRecord,false);
 await assert.rejects(f.review.runningTemplate('parent','other'),{statusCode:403});
 for(const key of ['registrations','checkins','ledger']){
  f.data[key].push({_id:'evidence',活动ID:'retired'});
  await assert.rejects(read,/retired（已归档/);
  f.data[key].pop();
 }
 active['状态']='已归档';
 await assert.rejects(read,/active（已归档/);
 active['状态']='进行中';
 retired['状态']='报名中';
 await assert.rejects(read,/retired（报名中/);
 retired['状态']='已归档';
 const previous=JSON.parse(retired['报名页配置']);
 for(const patch of [{parentActivityId:'unrelated'},{sourceActivityIds:['legacy']}]){
  configure(retired,{...previous,...patch});
  await assert.rejects(read,/retired（已归档/);
 }
 configure(retired,previous);
 for(const patch of [{complete:false},{eventIds:undefined},{eventIds:['missing']},{eventIds:['active','active']},{eventIds:['active','retired']}]){
  configure(f.event,{...parent,positionPlan:{...parent.positionPlan,...patch}});
  await assert.rejects(read,/retired（已归档/);
 }
 configure(f.event,parent);
 const state=await read(),proof=await f.review.previewRunningReview('parent',{token:state.token,items:[f.item]},'director');
 await f.review.submitRunningReview('parent',proof,'director');
 await assert.rejects(f.review.reopenRunningReview('parent',{reason:'历史负责人不可退回'},'other'),{statusCode:403});
 assert.equal((await f.review.reopenRunningReview('parent',{reason:'重新核对'},'director')).reopened,true);
});

test('a 16-session blood week keeps 384 participants reviewable without any 200-record ceiling',async()=>{
 // 现场规模：献血周按周一归周，16 个场次、每场 24 人 = 384 条参与记录。
 // 旧实现把明细整包写进「报名页配置」，48 条就会超出 10000 字符并被静默截断。
 const f=fixture(),base=JSON.parse(f.event['报名页配置']);
 base.ordinary={groupId:'blood-week'};base.bookingMode='grouped';base.positionPlan={groupId:'blood-week'};
 f.event['报名页配置']=JSON.stringify(base);f.event['批准摘要']=workflowApprovalHash(f.event);
 f.data.registrations=[];f.data.events=[f.event];
 for(let session=0;session<16;session+=1){
  const code=`session-${session}`,child={...f.event,_id:`child-${session}`,活动ID:code,报名页配置:JSON.stringify({...base,bookingMode:'unified',parentActivityId:'parent-code',positionPlan:undefined})};
  child['批准摘要']=workflowApprovalHash(child);f.data.events.push(child);
  for(let index=0;index<24;index+=1)f.data.registrations.push({_id:`reg-${session}-${index}`,活动ID:code,账号ID:`account-${session}-${index}`,姓名:`合成${session}-${index}`,学号:`2030${String(session).padStart(2,'0')}${String(index).padStart(2,'0')}`,报名状态:'已确认',签到照片ID:'synthetic-photo'});
 }
 assert.equal(f.data.registrations.length,384);
 const state=await f.review.runningReview('parent','director');
 assert.equal(state.canRecord,true);
 // 初次打开时没有已保存明细，前端按参与名单渲染 384 行待填。
 assert.equal(state.entries.length,0);
 const items=f.data.registrations.map(row=>({id:row._id,serviceHours:2,trainingHours:1,travelHours:1,decision:'pass',reason:'',evidenceChecked:true}));
 await f.review.saveRunningReview('parent',{token:state.token,items},'director');
 // 配置体积不随人数增长：明细在台账行里，一人一行。
 assert.ok(JSON.stringify(JSON.parse(f.event['报名页配置'])).length<2000);
 assert.equal(f.data.ledger.filter(isRunningLedgerRow).length,384);
 const saved=await f.review.runningReview('parent','director');
 assert.equal(saved.entries.length,384);assert.ok(saved.entries.every(entry=>entry.decision==='pass'));
 const proof=await f.review.previewRunningReview('parent',{token:saved.token,items},'director');
 await f.review.submitRunningReview('parent',{token:saved.token,items:proof.items,previewToken:proof.previewToken},'director');
 assert.equal(f.data.ledger.filter(isRunningLedgerRow).every(row=>row['状态']==='待批准'),true);
 f.data.ledger.reverse();assert.deepEqual(await f.review.submitRunningReview('parent',{token:saved.token,items:proof.items,previewToken:proof.previewToken},'director'),{submitted:true});
 const rolled=runningLedgerEntries(f.data,new Set(f.data.events.map(row=>row['活动ID'])));
 assert.equal(rolled.length,384);assert.equal(rolled[0].serviceHours,2);
});


test('bulk initial review preserves unselected records, refuses missing rejection reasons and revoked co-owners',async()=>{
 const f=fixture();delete f.data.registrations[0]['签到照片ID'];
 f.data.registrations.push({...f.data.registrations[0],_id:'two',学号:'00000002'});
 const c=JSON.parse(f.event['报名页配置']);c.coOwners=['other'];f.event['报名页配置']=JSON.stringify(c);f.event['批准摘要']=workflowApprovalHash(f.event);
 let state=await f.review.runningReview('parent','other');assert.equal(state.canRecord,true);
 await assert.rejects(f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,decision:'fail',reason:''},{...f.item,id:'two'}]},'other'),{statusCode:400});assert.equal(f.writes(),0);
 await f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,evidenceChecked:false}]},'other');
 state=await f.review.runningReview('parent','other');assert.deepEqual(state.entries.map(row=>row.id),['one']);
 await assert.rejects(f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'other'),{statusCode:409});
 const before=state.token;
 await f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,id:'two',decision:'fail',reason:'纸质名单核对未参加',evidenceChecked:false}]},'other');
 await assert.rejects(f.review.saveRunningReview('parent',{token:before,items:[f.item]},'other'),{statusCode:409});
 state=await f.review.runningReview('parent','other');assert.equal(state.entries.find(row=>row.id==='one').serviceHours,2);assert.equal(state.entries.find(row=>row.id==='two').decision,'fail');
 assert.equal(f.data.checkins.length,0);assert.equal(f.data.ledger.some(row=>row['状态']==='已批准'),false);
 f.roster.rows.find(row=>row.accountId==='other').active=false;await assert.rejects(f.review.saveRunningReview('parent',{token:state.token,items:state.entries},'other'),{statusCode:403});
});


test('legacy first review keeps every other record when a subset migrates to ledger storage',async()=>{
 const f=fixture();f.data.registrations.push({...f.data.registrations[0],_id:'two'});
 const c=JSON.parse(f.event['报名页配置']);c.runningReview={status:'draft',entries:[{...f.item,sourceDigest:'legacy'},{...f.item,id:'two',serviceHours:7,sourceDigest:'legacy'}]};f.event['报名页配置']=JSON.stringify(c);
 const state=await f.review.runningReview('parent','director');
 await f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,serviceHours:3}]},'director');
 const saved=await f.review.runningReview('parent','director');assert.equal(saved.entries.length,2);assert.equal(saved.entries.find(row=>row.id==='two').serviceHours,7);assert.equal(f.data.ledger.filter(isRunningLedgerRow).length,2);
});

test('a concurrent ledger edit invalidates the token even with an unchanged timestamp',async()=>{
 const f=fixture(),before=await f.review.runningReview('parent','director');await f.review.saveRunningReview('parent',{token:before.token,items:[f.item]},'director');
 const state=await f.review.runningReview('parent','director');f.data.ledger.find(isRunningLedgerRow)['服务时长']=9;
 await assert.rejects(f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director'),{statusCode:409});
});

for(const actor of ['director','super'])test(`paper attendance ${actor}: initial confirmation, separate final authorization, and locked export`,async()=>{
 const f=fixture();Object.assign(f.event,{地点:'合成场地',工作内容:'合成服务',报名日期:'2030-01-01',报名时段:'09:00-11:00'});f.event['批准摘要']=workflowApprovalHash(f.event);
 delete f.data.registrations[0]['签到照片ID'];Object.assign(f.roster.rows[0],{email:'director@example.test',emailVerified:true});
 f.roster.rows.push({accountId:'super',role:'global',region:'suzhou',categories:[],active:true});
 let state=await f.review.runningReview('parent',actor);
 const items=[{...f.item,evidenceChecked:false}];await f.review.saveRunningReview('parent',{token:state.token,items},actor);
 state=await f.review.runningReview('parent',actor);const proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},actor);
 await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},actor);
 const final=createFinalHours({...f.storage,now:()=>123456}),sheet=await final.finalHours('parent','chair');assert.equal(sheet.canEdit,true);
 await assert.rejects(final.exportFinalHours('parent',{token:sheet.token},'director'),{statusCode:403});
 await final.saveFinalHours('parent',{token:sheet.token,items:[{id:'one',decision:'pass',reason:''}]},'chair');
 const saved=await final.finalHours('parent','chair');await final.exportFinalHours('parent',{token:saved.token},'chair');
 assert.equal(f.event['状态'],'已结束');assert.equal(f.data.checkins.length,0);assert.equal(f.data.registrations[0]['报名状态'],'已确认');
 assert.ok((await final.downloadFinalHours('parent','director')).buffer.length>0);
 await assert.rejects(final.saveFinalHours('parent',{token:saved.token,items:[{id:'one',decision:'pass'}]},'chair'),{statusCode:409});
});
test('template download carries the roster identity, disambiguation columns and preset hours; refused without review authority',async()=>{
 const f=fixture(),reg=f.data.registrations[0];
 reg['报名日期']='2026-10-26';reg['报名时段']='上午';reg['岗位']='引导岗';
 const settings=JSON.parse(f.event['报名页配置']);settings.positionHours={serviceHours:4,trainingHours:0,travelHours:1};
 f.event['报名页配置']=JSON.stringify(settings);f.event['批准摘要']=workflowApprovalHash(f.event);
 const file=await f.review.runningTemplate('parent','director');
 assert.match(file.filename,/时长初审名单\.xlsx$/);
 // 回读走的是与上传完全相同的解析器：列名一旦分叉，这里就会先炸。
 const rows=await parseRunningFile({name:'template.xlsx',bytes:file.buffer.toString('base64')});
 assert.deepEqual(Object.keys(rows[0]).sort(),['姓名','学号','岗位','日期','时段','报名ID','服务时长','培训时长','交通时长'].sort());
 assert.equal(rows[0]['姓名'],'合成甲');assert.equal(rows[0]['学号'],'20300001');
 assert.equal(rows[0]['岗位'],'引导岗');assert.equal(rows[0]['日期'],'2026-10-26');assert.equal(rows[0]['时段'],'上午');
 assert.equal(rows[0]['报名ID'],'one');
 // 模板必须是可上传的：同一份数据能唯一匹配回这条报名记录。
 assert.equal(matchRunningImport(rows,[reg],[{活动ID:'parent-code',岗位:'引导岗'}])[0].id,'one');
 for(const actor of ['other','chair'])await assert.rejects(f.review.runningTemplate('parent',actor),{statusCode:403});
});
test('submitted review can be reopened to include a missed session without losing ledger rows',async()=>{
 const f=fixture(),state=await f.review.runningReview('parent','director');
 await f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director');
 const saved=await f.review.runningReview('parent','director'),proof=await f.review.previewRunningReview('parent',{token:saved.token,items:saved.entries},'director');
 await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
 const ledgerBefore=f.data.ledger.length;
 await assert.rejects(f.review.reopenRunningReview('parent',{},'director'),{statusCode:400});
 await f.review.reopenRunningReview('parent',{reason:'上午场遗漏'},'director');
 const reopened=JSON.parse(f.event['报名页配置']).runningReview;
 assert.equal(reopened.status,'draft');
 assert.equal(reopened.reopenReason,'上午场遗漏');
 assert.equal(f.data.ledger.length,ledgerBefore);
 assert.equal((await f.review.runningReview('parent','director')).canRecord,true);
});


test('explicit reopen recovers a changed enrollment without discarding other saved final edits',async()=>{
 const f=fixture();Object.assign(f.event,{地点:'合成场地',工作内容:'合成服务',报名日期:'2030-01-01',报名时段:'09:00-11:00'});f.event['批准摘要']=workflowApprovalHash(f.event);
 const rejected={_id:'rejected',活动ID:'parent-code',账号ID:'late-member',姓名:'合成补确认',学号:'20300002',报名状态:'未入选',报名日期:'2030-01-01',报名时段:'09:00-11:00'};f.data.registrations.push(rejected);
 let state=await f.review.runningReview('parent','director');await f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director');state=await f.review.runningReview('parent','director');let proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'director');await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
 const final=createFinalHours({...f.storage,now:()=>123456});let sheet=await final.finalHours('parent','chair');await final.saveFinalHours('parent',{token:sheet.token,items:[{id:'one',serviceHours:3,remark:'其他有效终审修改'}]},'chair');
 rejected['报名状态']='已确认';await assert.rejects(final.finalHours('parent','chair'),/参与或签到依据已改变/);
 await assert.rejects(f.review.reopenRunningReview('parent',{reason:'核对原报名变化'},'other'),{statusCode:403});
 await f.review.reopenRunningReview('parent',{reason:'负责人核对新增实际参加人员'},'director');state=await f.review.runningReview('parent','director');assert.equal(state.entries.find(row=>row.id==='one').decision,'pass');
 await f.review.saveRunningReview('parent',{token:state.token,items:[{...f.item,id:'rejected',evidenceChecked:false}]},'director');state=await f.review.runningReview('parent','director');proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'director');await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
 sheet=await final.finalHours('parent','chair');assert.equal(sheet.rows.length,2);assert.equal(sheet.rows.find(row=>row.id==='one').serviceHours,3);assert.equal(sheet.rows.find(row=>row.id==='one').remark,'其他有效终审修改');
});

/**
 * 摘要只认「参与与签到依据」。
 *
 * 生产事故：某项目初审提交后，报名行的修订痕迹被自动化补写，终审一打开就报
 * 「参与或签到依据已改变」——改的并不是依据。根因是 v1 把整行对象（六十多列）
 * 塞进 sha256 且不排序。下面把这些口径钉住。
 */
const legacyDigest=(events,registrations,checkins,ledger)=>{
 const ids=new Set(events.filter(row=>workflowConfig(row).bookingMode!=='grouped').map(row=>row['活动ID']));
 return createHash('sha256').update(JSON.stringify([events.map(row=>[row._id,row['活动ID'],row['状态'],row['申请版本'],row['批准摘要']]),registrations,checkins.filter(row=>ids.has(row['活动ID'])),ledger.filter(row=>ids.has(row['活动ID'])&&!isWorkspaceHoursRow(row))])).digest('hex');
};
test('source digest ignores unrelated columns and transport ordering',()=>{
 const f=fixture(),{data}=f;
 const base=runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger);
 assert.ok(isV2SourceDigest(base));
 Object.assign(data.registrations[0],{姓名:'改名后的姓名',院系:'换过的院系',邮箱:'other@example.test',录入状态:'已录入',处理说明:'补写的审核说明',修改时间:'2030-01-02T00:00:00Z',修改者:'automation',备注:'补写备注',岗位:'换岗'});
 assert.equal(runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger),base,'无关列不得改变摘要');
 // 表服务换一种行序返回同一批行：身份集合没变，摘要必须不变。
 data.registrations.push({...data.registrations[0],_id:'two',学号:'20300002'});
 data.checkins.push({_id:'c1',报名行ID:'one',活动ID:'parent-code',账号ID:'account-one',学号:'20300001'});
 const populated=runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger);
 data.registrations.reverse();data.checkins.reverse();
 assert.equal(runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger),populated,'行序不得改变摘要');
 const reg=data.registrations.find(row=>row._id==='one');
 for(const [key,value] of [['报名状态','已签到'],['请假状态','已批准'],['签到照片ID','another-photo'],['签到行ID','c1'],['学号','20309999'],['报名日期','2030-02-02'],['报名时段','13:00-15:00']]){
  const before=runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger),saved=reg[key];
  reg[key]=value;
  assert.notEqual(runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger),before,`${key} 属于参与依据，必须改变摘要`);
  reg[key]=saved;
 }
});
/**
 * v3 口径：项目容器不参与来源摘要。
 *
 * 生产事故（2026-11-27「11.27 防艾展台」）：初审提交后负责人编辑了项目的父活动并
 * 重新审批。父活动自己没有任何报名行，却把整份摘要换掉，终审一打开就 409，
 * 对应的报名行与逐人证据其实一条都没变。
 */
test('the project container stays out of the current source digest',()=>{
 const f=fixture(),c=JSON.parse(f.event['报名页配置']);
 c.ordinary={groupId:'synthetic-container'};c.bookingMode='grouped';c.positionPlan={groupId:'synthetic-container'};
 f.event['报名页配置']=JSON.stringify(c);f.event['批准摘要']=workflowApprovalHash(f.event);
 const session={...f.event,_id:'session',活动ID:'session-code',报名页配置:JSON.stringify({...c,bookingMode:'unified',parentActivityId:'parent-code'})};
 session['批准摘要']=workflowApprovalHash(session);f.data.events.push(session);
 f.data.registrations[0]['活动ID']='session-code';
 const digest=()=>currentSourceDigest(f.data.events,f.data.registrations,f.data.checkins,f.data.ledger);
 const before=digest();
 assert.match(before,/^v3:[0-9a-f]{64}$/);
 // v2 的历史口径把容器算进去：这条断言保证存量冻结值仍能按它自己的口径重算。
 const legacyBefore=runningSourceDigest(f.data.events,f.data.registrations,f.data.checkins,f.data.ledger);
 Object.assign(f.event,{申请版本:'7'});f.event['批准摘要']=workflowApprovalHash(f.event);
 assert.notEqual(runningSourceDigest(f.data.events,f.data.registrations,f.data.checkins,f.data.ledger),legacyBefore,'v2 仍按原口径把容器算进去');
 assert.equal(digest(),before,'项目容器不得改变「参与与签到依据」');
 session['申请版本']='2';session['批准摘要']=workflowApprovalHash(session);
 assert.notEqual(digest(),before,'承载报名的班次重新审批仍属于参与依据');
});
test('legacy whole-row digests are still recomputed with their own recipe',()=>{
 const f=fixture(),{data}=f;
 const legacy=legacyDigest(data.events,data.registrations,data.checkins,data.ledger);
 assert.equal(legacy.length,64);assert.equal(isV2SourceDigest(legacy),false);
 assert.equal(recomputeSourceDigest(legacy,data.events,data.registrations,data.checkins,data.ledger),legacy,'存量摘要必须能按旧口径重算出同一个值');
 const current=runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger);
 assert.equal(recomputeSourceDigest(current,data.events,data.registrations,data.checkins,data.ledger),current);
});
test('unrelated column writes no longer block an in-flight final review',async()=>{
 const store=createActivityLifecycleStore(),f=fixture(store);
 Object.assign(f.event,{地点:'合成场地',工作内容:'合成服务',报名日期:'2030-01-01',报名时段:'09:00-11:00'});
 f.event['批准摘要']=workflowApprovalHash(f.event);
 Object.assign(f.roster.rows[0],{email:'synthetic@example.test',emailVerified:true});
 let state=await f.review.runningReview('parent','director');await f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director');
 state=await f.review.runningReview('parent','director');const proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'director');
 await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
 Object.assign(f.data.registrations[0],{修改时间:'2030-01-02T00:00:00Z',修改者:'automation',录入状态:'已录入'});
 const sheet=await createFinalHours({...f.storage,stateStore:store,now:()=>123456}).finalHours('parent','chair');
 assert.equal(sheet.status,'review');assert.equal(sheet.rows[0].serviceHours,2);
});
test('saved first-review decisions survive unrelated registration writes',async()=>{
 const f=fixture(),state=await f.review.runningReview('parent','director');
 await f.review.saveRunningReview('parent',{token:state.token,items:[f.item]},'director');
 Object.assign(f.data.registrations[0],{修改时间:'2030-01-02T00:00:00Z',修改者:'automation',姓名:'改名',院系:'换院系',录入状态:'已录入'});
 const kept=await f.review.runningReview('parent','director');
 assert.equal(kept.entries[0].decision,'pass');assert.equal(kept.entries[0].evidenceChecked,true);assert.equal(kept.entries[0].serviceHours,2);
 // 依据变了仍然要清空，不能把校验改没了。
 f.data.registrations[0]['签到照片ID']='different-photo';
 const cleared=await f.review.runningReview('parent','director');
 assert.equal(cleared.entries[0].decision,'');assert.equal(cleared.entries[0].evidenceChecked,false);
});

/**
 * 补录行（`WMH-`）的口径分叉。
 *
 * 生产事故：11.15 YABC（八）初审提交后进终审，报「参与或签到依据已改变」。
 * 根因是初审把补录行算进来源摘要、终审又把它剔出去——冻结值永远比重算值多一条。
 * 补录人员本就由终审的独立通道核验，两个口径必须一起排除。
 */
test('manual-hours rows stay out of the new source digest but never out of the legacy one',()=>{
 const f=fixture(),{data}=f;
 const manual={_id:'manual-one',活动ID:'parent-code',账号ID:'manual:20300002',姓名:'合成补录',学号:'20300002',报名状态:'已确认',报名ID:'WMH-synthetic-request'};
 data.registrations.push(manual);
 data.checkins.push({_id:'check-manual',报名行ID:'manual-one',活动ID:'parent-code',账号ID:'manual:20300002',学号:'20300002'});
 const withManual=runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger);
 const withoutManual=runningSourceDigest(data.events,data.registrations.filter(row=>row._id!=='manual-one'),data.checkins.filter(row=>row._id!=='check-manual'),data.ledger);
 assert.ok(isV2SourceDigest(withManual));
 assert.equal(withManual,withoutManual,'补录行及其签到不得进入摘要');
 // v1 是冻结值：口径必须原样保留，否则存量在途项目全都对不上。
 const legacy=legacyDigest(data.events,data.registrations,data.checkins,data.ledger);
 assert.notEqual(legacy,legacyDigest(data.events,data.registrations.filter(row=>row._id!=='manual-one'),data.checkins,data.ledger),'v1 仍按整行计算，补录行参与其中');
 assert.equal(recomputeSourceDigest(legacy,data.events,data.registrations,data.checkins,data.ledger),legacy);
});

test('a manual-hours participant never enters the first review and never blocks the final review',async()=>{
 const store=createActivityLifecycleStore(),f=fixture(store);
 try{
  Object.assign(f.event,{地点:'合成场地',工作内容:'合成服务',报名日期:'2030-01-01',报名时段:'09:00-11:00'});
  f.event['批准摘要']=workflowApprovalHash(f.event);
  Object.assign(f.roster.rows[0],{email:'synthetic@example.test',emailVerified:true});
  f.data.registrations.push({_id:'manual-one',活动ID:'parent-code',账号ID:'manual:20300002',姓名:'合成补录',学号:'20300002',报名状态:'已签到',报名ID:'WMH-synthetic-request'});
  const hours={serviceHours:2,trainingHours:0,travelHours:0,decision:'pass',reason:'',evidenceChecked:true};
  let state=await f.review.runningReview('parent','director');
  // 补录行没有 RUNNING 台账行：留在初审名单里只会按岗位预设时长出现，把补录时填的
  // 实际时长顶掉，模板与上传结果也会跟着回落到预设值。
  await assert.rejects(f.review.saveRunningReview('parent',{token:state.token,items:[{id:'one',...hours},{id:'manual-one',...hours}]},'director'),{statusCode:409});
  await f.review.saveRunningReview('parent',{token:state.token,items:[{id:'one',...hours}]},'director');
  state=await f.review.runningReview('parent','director');
  assert.deepEqual(state.entries.map(entry=>entry.id),['one'],'补录行不进初审名单');
  const proof=await f.review.previewRunningReview('parent',{token:state.token,items:state.entries},'director');
  await f.review.submitRunningReview('parent',{token:proof.token,items:proof.items,previewToken:proof.previewToken},'director');
  // 补录依据随后被写入（签到行晚到），也不该推翻已经冻结的初审来源。
  f.data.checkins.push({_id:'check-manual',报名行ID:'manual-one',活动ID:'parent-code',账号ID:'manual:20300002',学号:'20300002'});
  const sheet=await createFinalHours({...f.storage,stateStore:store,now:()=>123456}).finalHours('parent','chair');
  assert.equal(sheet.status,'review');
  assert.equal(sheet.rows.length,1,'终审常规行只包含非补录参与者');
 }finally{store.close();}
});

test('an uploaded first-review sheet cannot overwrite a supplemented person with preset hours',async()=>{
 const store=createActivityLifecycleStore(),f=fixture(store);
 try{
  Object.assign(f.event,{地点:'合成场地',工作内容:'合成服务',报名日期:'2030-01-01',报名时段:'09:00-11:00'});
  f.event['批准摘要']=workflowApprovalHash(f.event);
  Object.assign(f.roster.rows[0],{email:'synthetic@example.test',emailVerified:true});
  f.data.registrations.push({_id:'manual-one',活动ID:'parent-code',账号ID:'manual:20300002',姓名:'合成补录',学号:'20300002',报名状态:'已签到',报名ID:'WMH-synthetic-request'});
  // 补录人员没有初审台账行，模板里也就没有他；上传只按初审名单匹配，
  // 不会再因为「缺了补录这一行」被整份打回，也不会用岗位预设时长覆盖他。
  const imported=await f.review.importRunningReview('parent',[{姓名:'合成甲',学号:'20300001',服务时长:3,培训时长:0,交通时长:0}],'director');
  assert.deepEqual(imported.items.map(item=>item.id),['one'],'上传只匹配初审名单');
  // 强行把补录人员写进上传文件也匹配不上：名单里根本没有他。
  await assert.rejects(f.review.importRunningReview('parent',[{姓名:'合成甲',学号:'20300001',服务时长:3,培训时长:0,交通时长:0},{姓名:'合成补录',学号:'20300002',服务时长:3.5,培训时长:0,交通时长:0}],'director'),{code:'running_import_invalid'});
 }finally{store.close();}
});
