import test from 'node:test';
import assert from 'node:assert/strict';
import {managementRoutes} from '../lib/events/management-api.js';
import {telemetryRoute} from '../public/app/shared/telemetry-route.js';

function fixture(){
 const event={_id:'e',活动ID:'a',活动名称:'合成献血车',负责人:'admin'},row={_id:'r',活动ID:'a',账号ID:'u',姓名:'合成同学',报名状态:'已确认',报名日期:'2030-10-23',报名时段:'10:00-12:00'};
 const state={detail:{legacy:[],warnings:[]},account:{accountId:'u',email:'verified@example.test',emailVerified:true,status:'启用'},messages:[],audits:[],result:{ok:true,transport:'smtp'}};
 const ctx={readJson:async req=>req.body,json:(_res,status,body)=>({status,...body}),actor:()=> 'admin',getDirectory:async()=>[state.account],audit:async(...args)=>state.audits.push(args),sendResultMail:async message=>{state.messages.push(message);if(state.error)throw state.error;return state.result;}};
 const w={detail:async()=>({events:[event],registrations:[row]}),attendanceDetail:async()=>state.detail};
 const call=(body={registrationId:'r'},session={role:'super_admin'})=>managementRoutes({method:'POST',body},null,new URL('https://fixture.test/api/volunteer/workflow/events/e/attendance-reminder'),ctx,w,session);
 return {state,row,event,call};
}
test('reminder checks current website and legacy evidence before sending',async()=>{
 for(const evidence of [{报名状态:'已签到'},{签到照片ID:'photo'},{签到行ID:'checkin'}]){
  const f=fixture();Object.assign(f.row,evidence);assert.equal((await f.call()).message,'该同学已签到');assert.equal(f.state.messages.length,0);
 }
 for(const detail of [{hasPhoto:true},{verified:{by:'admin'}},{legacy:[{time:'2030-10-23'}]}]){
  const f=fixture();f.state.detail=detail;assert.equal((await f.call()).status,'checked_in');assert.equal(f.state.messages.length,0);
 }
});
test('reminder uses verified account address, session information and stable retry key',async()=>{
 const f=fixture();f.row.邮箱='stale@example.test';
 assert.equal((await f.call()).status,'sent');assert.equal((await f.call()).status,'sent');
 const [a,b]=f.state.messages;assert.equal(a.to,'verified@example.test');assert.equal(a.idempotencyKey,b.idempotencyKey);assert.match(a.text,/2030-10-23/);assert.match(a.text,/https:\/\/njuredcross.cn\/me/);assert.equal(a.templateId,'attendance-reminder');assert.equal(a.templateVariables['报名网址'],'https://njuredcross.cn/me');assert.equal(a.templateRendered,undefined);assert.equal(f.state.audits.length,2);
});
test('reminder rejects unauthorized, invalid, unavailable and unverified targets without mail',async()=>{
 const f=fixture();assert.equal((await f.call({},{})).status,400);assert.equal((await f.call(undefined,{role:'volunteer'})).status,403);assert.equal((await f.call({registrationId:'other'})).status,404);
 for(const status of ['已请假','未入选','待确认']){f.row.报名状态=status;assert.equal((await f.call()).status,409);}f.row.报名状态='已确认';
 for(const leave of ['已批准','待审批']){f.row.请假状态=leave;assert.equal((await f.call()).status,409);}f.row.请假状态='';
 f.state.account.emailVerified=false;assert.equal((await f.call()).status,409);f.state.account.emailVerified=true;
 f.state.detail.warnings=['旧签到表暂时读取失败'];assert.equal((await f.call()).status,409);assert.equal(f.state.messages.length,0);
});
test('mail failure, console transport, ambiguous result and timeout never report sent or expose secrets',async()=>{
 for(const result of [{ok:false,retryable:true},{ok:true,transport:'console'},undefined]){const f=fixture();f.state.result=result;const response=await f.call();assert.equal(response.status,503);assert.equal(response.ok,false);}
 const f=fixture();f.state.error=Object.assign(Error('private@example.test SMTP secret'),{code:'ETIMEDOUT'});const response=await f.call();assert.equal(response.status,503);assert.doesNotMatch(JSON.stringify(response),/private|secret/);
 assert.equal(telemetryRoute('/api/volunteer/workflow/events/private-id/attendance-reminder?email=secret'),'/api/volunteer/workflow/events/:id/attendance-reminder');
});
