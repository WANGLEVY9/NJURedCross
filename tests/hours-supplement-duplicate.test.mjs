import test from 'node:test';
import assert from 'node:assert/strict';
import {createFinalHours} from '../lib/events/final-hours.js';
import {runningSourceDigest} from '../lib/events/running-review.js';
import {workflowApprovalHash,workflowEventApproved} from '../lib/events/workflow.js';
import {createWorkspaceApprovalRouting} from '../lib/events/workspace-approval-routing.js';
import {createMutationQueue} from '../lib/events/safety.js';

/** 生产事故：同一人在项目内两个同时段岗位各有一条补录，终审按学号合并成一行。 */
function fixture(){
 const event={_id:'p',活动ID:'p-code',活动名称:'合成补录活动',状态:'进行中',申请版本:'1',批准版本:'1',负责人账号ID:'director',
  活动地区:'苏州地区',组织类别:'生命中心',地点:'合成场馆',工作内容:'合成服务',报名日期:'2030-01-01',报名时段:'09:00—12:00',岗位:'现场服务',
  报名页配置:JSON.stringify({workspaceSubmission:{origin:true},region:'苏州活动',center:'生命中心',approval:{mode:'workspace-regional',region:'suzhou',category:'生命中心',version:'1'}})};
 const manual=(id,rid,activityId='p-code')=>({_id:id,活动ID:activityId,姓名:'张鹏',学号:'00654321',账号ID:'member',院系:'合成学院',
  报名日期:'2030-01-01',报名时段:'09:00—12:00',报名状态:'已签到',是否报名成功:'true',签到行ID:`chk-${id}`,
  报名ID:`WMH-${rid}-${'b'.repeat(32)}`,岗位:'现场服务',处理说明:'时长补录'});
 const second={...event,_id:'p2',活动ID:'p-code-2',岗位:'另一个同时段岗位'};
 const data={events:[event,second],
  registrations:[{_id:'r',活动ID:'p-code',姓名:'合成甲',学号:'00123456',账号ID:'r-member',报名状态:'已签到',签到照片ID:'p'},
   manual('m1','11111111-1111-1111-1111-111111111111'),manual('m2','22222222-2222-2222-2222-222222222222','p-code-2')],
  checkins:[],ledger:[]};
 const config=JSON.parse(event['报名页配置']);
 config.ordinary={groupId:'synthetic-project'};
 config.runningReview={status:'submitted',sourceDigest:'',previewToken:'proof',
  entries:[{id:'r',serviceHours:3,trainingHours:1,travelHours:0,decision:'pass',reason:'',evidenceChecked:true}]};
 event['报名页配置']=JSON.stringify(config);
 second['报名页配置']=event['报名页配置'];
 delete event['批准摘要'];event['批准摘要']=workflowApprovalHash(event);
 delete second['批准摘要'];second['批准摘要']=workflowApprovalHash(second);
 config.runningReview.sourceDigest=runningSourceDigest(data.events,data.registrations,data.checkins,data.ledger);
 event['报名页配置']=JSON.stringify(config);second['报名页配置']=event['报名页配置'];
 const meta=(rid,approval,activityId='p-code')=>({_id:`fin-${rid}`,幂等键:`FINAL:${rid}`,报名行ID:rid,活动ID:activityId,学号:'00654321',
  服务时长:2,培训时长:1,交通时长:0,具体工作地点:'合成场馆',正式工作日期:'2030-01-01',工作内容:'合成服务',状态:'待批准',
  备注:JSON.stringify({v:2,d:'pass',e:true,f:'manual',r:'',m:{requestId:rid,fingerprint:'x',addedBy:'director',approval}})});
 data.ledger.push(meta('m1','pending'),meta('m2','pending','p-code-2'));
 const roster={complete:true,rows:[
  {accountId:'director',region:'suzhou',role:'director',categories:['生命中心'],active:true,emailVerified:true,email:'director@example.test'},
  {accountId:'chair',region:'suzhou',role:'presidium',categories:[],active:true,emailVerified:true,email:'chair@example.test'}]};
 const routing=createWorkspaceApprovalRouting({getRoster:async()=>structuredClone(roster)});
 const update=async(table,row,patch)=>{const target=table==='events'?data.events.find(x=>x._id===row._id)||row:data.ledger.find(x=>x._id===row._id)||row;Object.assign(target,patch);Object.assign(row,patch);};
 const appendRows=async(table,rows)=>rows.map(row=>({...row,_id:`row-${Math.random()}`}));
 const updateRows=async(table,rows,patchOf)=>{for(const row of rows){const patch=patchOf(row),target=data.ledger.find(x=>x._id===row._id)||row;Object.assign(target,patch);Object.assign(row,patch);}};
 const service=createFinalHours({read:async()=>structuredClone(data),write:createMutationQueue(),update,append:async()=>{throw Error('unexpected append');},appendRows,updateRows,
  WF:{events:'events',ledger:'ledger',registrations:'registrations'},approved:workflowEventApproved,
  authorizeRead:routing.assertRegistrar,authorizeReview:routing.assertHoursReviewer,authorizeSupplement:routing.assertHoursRecorder,
  recipient:routing.hoursRecipient,manualEvidence:()=>true,now:()=>1700000000000});
 return {service,data};
}

test('one confirmation approves every pending supplement row merged under the same student',async()=>{
 const {service,data}=fixture();
 const sheet=await service.finalHours('p','chair');
 const merged=sheet.rows.find(row=>row.studentId==='00654321');
 assert.equal(merged.memberIds.length,2);
 assert.equal(merged.manualApproval,'pending');
 const result=await service.confirmSupplement('p',{rowId:merged.id},'chair');
 assert.equal(result.count,2,'两条待确认补录必须一次全部确认');
 const after=await service.finalHours('p','chair');
 assert.equal(after.rows.find(row=>row.studentId==='00654321').manualApproval,'approved');
 assert.ok(data.ledger.every(row=>JSON.parse(row['备注']).m.approval==='approved'));
 // 再点一次应幂等，且不影响已确认结果。
 await service.confirmSupplement('p',{rowId:after.rows.find(row=>row.studentId==='00654321').id},'chair');
 const final=await service.finalHours('p','chair');
 assert.equal(final.rows.find(row=>row.studentId==='00654321').manualApproval,'approved');
});
