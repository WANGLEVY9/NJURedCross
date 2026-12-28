import {memberReadStage} from './member-read-diagnostics.js';
import {scheduledSession} from '../../public/app/shared/schedule-board-layout.js';
import {specialScheduleRoutes} from './special-schedule-api.js';
import {specialRegistryRoutes} from './special-registry-api.js';
import {registryType} from './special-registry.js';
import {assertHoursReviewAuthority} from './hours-review-authority.js';
import {missingProfileFields} from '../../public/app/shared/profile-completeness.js';
import {registrationLeavePolicy} from '../../public/app/shared/registration-leave.js';
import {activityInformationView} from './activity-information-view.js';
import {projectEvents,projectEventGroups,projectEventsFrom} from '../../public/app/shared/activity-projects.js';
import { activityChangeRoutes } from './activity-change-api.js';
import {publicWorkflowEvents} from './public-workflow-events.js';
import {activityGroupId,activityProjectKey} from '../../public/app/shared/activity-projects.js';
import {publishedRosterRow,rosterReview} from '../../public/app/shared/roster-review.js';
import { managementRoutes, mailStatusForEvents } from './management-api.js';
import { consoleScopeError, hasPermission, isAccountActive } from '../permissions.js';
import { apiFailure } from '../http/errors.js';
import { displayRead, invalidateDisplayReads } from '../http/display-reads.js';
import { observer } from '../observability.js';
const CATALOG_DESCRIBE_CLIENT = {};
/** Console mutations + private student view. No credentials or raw tables on public routes. */
import { registrationResult, workflowConfig } from './blood-roster.js';
import {ordinaryConfig} from './ordinary-groups.js';
import {hasRunningEntry,isWorkspaceHoursRow} from './running-review.js';
import { sendPhoto } from './attendance-photo.js';

/**
 * 停点即通知已报名者：只向所选班次（日期×点位×时段）已确认/待筛选/已签到
 * （排除请假待审批）的报名者发信，其余班次不受打扰。
 * 幂等键 stop:{session}:{registration}:{停点时刻} —— 同一次停点重试不重复发信，
 * 恢复后再次停点属于新的通知事件。通知失败不推翻停点本身，仅回执计数供界面提示。
 */
async function notifyStopRegistrants(ctx, w, id, reason, ids, at) {
  const send = ctx.sendStopMail || ctx.sendHoursMail;
  if (!send) return { sent: 0, failed: 0, total: 0, skipped: true };
  try {
    const data = await w.detail(id);
    const wanted = new Set((Array.isArray(ids) && ids.length ? ids : [id]).map(String));
    const targets = data.events.filter((e) => wanted.has(String(e._id)));
    if (!targets.length) return { sent: 0, failed: 0, total: 0 };
    const sessionOf = new Map();
    for (const session of targets) {
      const legacy = workflowConfig(session).sourceActivityIds || [];
      for (const key of [session['活动ID'], ...legacy]) sessionOf.set(String(key), session);
    }
    const rows = data.registrations.filter((r) => sessionOf.has(String(r['活动ID'])) && ['已确认', '待筛选', '已签到'].includes(r['报名状态']) && r['请假状态'] !== '待审批');
    let sent = 0, failed = 0;
    for (const row of rows) {
      const session = sessionOf.get(String(row['活动ID']));
      const to = String(row['邮箱'] || '');
      if (!to.includes('@')) { failed++; continue; }
      const place = row['地点'] || session['地点'] || '';
      try {
        const r = await send({
          to,
          subject: `【停点通知】${session['活动名称']} ${row['报名日期'] || ''} ${row['报名时段'] || ''}`,
          text: `同学你好：你报名的「${session['活动名称']}」（${row['报名日期'] || ''} ${row['报名时段'] || ''}${place ? '，' + place : ''}）因故临时停点。原因：${reason}。该班次不再进行，无需前往；其他班次不受影响，后续安排以平台通知为准。`,
          kind: 'workflow-stop',
          idempotencyKey: `stop:${session._id}:${row._id}:${at || ''}`,
        });
        if (r && r.ok) sent++; else failed++;
      } catch { failed++; }
    }
    return { sent, failed, total: rows.length, sessions: targets.length };
  } catch {
    return { sent: 0, failed: 0, total: 0, error: true };
  }
}
import { attendanceRequests, ATTENDANCE_REQUEST_STATUS } from './attendance-request-store.js';
import { attendanceWindowOpen } from './attendance-window.js';
import { submitAttendancePhoto } from './attendance-submission.js';
/** 凭证分层目录所需的业务归属；缺字段时由存储层降级为「未关联…」。 */
const evidenceContext=(row,code,events=[])=>({
 eventId:row?.['活动ID']||'',eventName:row?.['活动名称']||events.find(item=>item['活动ID']===row?.['活动ID'])?.['活动名称']||'',
 name:row?.['姓名']||'',registrationCode:row?.['报名ID']||code,studentId:row?.['学号']||'',
 date:row?.['报名日期']||'',signedAt:new Date().toISOString(),
});
import { workflowParticipant } from './participant.js';
import { sendHoursWorkbook } from './hours-workbook.js';
import {approvalRoutingRoutes} from './approval-routing.js';
import {assertRecordAuthority,eventRoleError} from './organization-authority.js';
import {workspaceDraftRoutes} from './workspace-draft-api.js';
import {parseRunningFile} from './running-import.js';
import {manualHoursInput} from './manual-hours.js';
const workspaceDraftsRoot='/api/volunteer/workflow/workspace-drafts';
/** Resolve only account references already present in a management detail payload. */
function activityDisplayNames(events,resolve){
 if(typeof resolve!=='function')return {};
 const refs=new Set();
 for(const row of events||[]){
  let c={};try{c=JSON.parse(row['报名页配置']||'{}');}catch{}
  for(const value of [row['负责人账号ID'],row['审批人'],...(c.coOwners||[]),...(c.workspaceReviewerIds||[]),...(c.approval?.reviewerIds||[])])if(value)refs.add(String(value));
 }
 const names={};
 for(const ref of refs){
  const name=String(resolve(ref)||'').trim();
  if(name)names[ref]=name;
 }
 return names;
}
/** 时长初审整份名单的请求体上限：384 条约 90KB，留出增长余量。 */
const RUNNING_REVIEW_BODY_LIMIT=1024*1024;
/** Wake result delivery after committed decisions. Never awaits SMTP in the request. */
function notifyDecisions(ctx,items){
 if(!items.length)return false;
 try{
  if(ctx.notifyRegistrationDecisions)return ctx.notifyRegistrationDecisions(items)!==false;
  if(ctx.queueRegistrationNotifications){ctx.queueRegistrationNotifications();return true;}
 }catch{/* The decision is committed; delivery is reconciled separately. */}
 return false;
}
function attendanceOpen(event,events){return attendanceWindowOpen(event,events,Date.now());}
const withActivityGroupIds=events=>events.map(event=>({...event,groupId:activityGroupId(event)}));
export async function workflowRoutes(req,res,url,ctx){
 const admin=url.pathname.startsWith('/api/volunteer/workflow');
 const student=url.pathname.startsWith('/api/portal/workflow');
 const publicList=url.pathname==='/api/public/workflow/events';
 if(!admin&&!student&&!publicList)return false;
 if(publicList&&req.method!=='GET')return ctx.json(res,405,{ok:false,message:'仅支持读取'});
 let authority;
 const mutating=!['GET','HEAD'].includes(req.method);
 const session=admin&&ctx.getEventAuthority?ctx.requirePortalSession(req,res):admin?ctx.requireConsoleAccess(req,res,'events'):student?ctx.requirePortalSession(req,res):null;
 if((admin||student)&&!session)return;
 // A small read-only capability response; no source tables or mutation are loaded.
 if(admin&&req.method==='GET'&&url.pathname==='/api/volunteer/workflow/management-tools'){
  const current=ctx.getEventAuthority?await ctx.getEventAuthority(session,{allowCache:true}):null;
  if(ctx.getEventAuthority&&!current)return ctx.json(res,403,{ok:false,message:'管理权限暂不可用'});
  const account=current?.account||await ctx.getAccount(session);
  return ctx.json(res,200,{ok:true,capabilities:{enableRegistry:account?.role==='super_admin'&&account.emailVerified===true&&isAccountActive(account),bloodSchedule:current?current.global===true:true,
   ...(current?.statisticsRegions?.length?{activityStatistics:true}:{})}});
 }
 // A disabled workspace must answer before reading activity authority. The
 // capability probe is a cheap feature gate, not an operation-scoped read.
 if(admin&&req.method==='GET'&&url.pathname===workspaceDraftsRoot+'/capabilities'&&!ctx.getWorkspaceDrafts){
  return ctx.json(res,200,{ok:true,capabilities:{enabled:false,rosterAvailable:false,canSubmit:false}});
 }
 if(admin&&ctx.getEventAuthority){
  // 展示读允许复用缓存的权限证据；写请求必须直读权威源再判定。
  authority=await ctx.getEventAuthority(session,{allowCache:!mutating});
  const denyEntry=()=>{
   const failure=apiFailure(authority.missingEventsScope?consoleScopeError('events'):eventRoleError());
   return ctx.json(res,failure.status,failure.payload);
  };
  if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/activity-statistics'){
   const regions=authority.statisticsRegions||[];
   if(!regions.length){
    const failure=apiFailure(authority.missingEventsScope?consoleScopeError('events'):eventRoleError('activity_presidium','当前账号缺少主席团活动统计查看权限。'));
    return ctx.json(res,failure.status,failure.payload);
   }
   const result=await (await ctx.getWorkflow()).statistics({regions,tag:url.searchParams.get('tag')});
   return ctx.json(res,200,{ok:true,result});
  }
  if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/relationship-integrity'){
   if(!authority.canEnter)return denyEntry();
   return ctx.json(res,200,{ok:true,result:await (await ctx.getWorkflow()).relationshipIntegrity(authority.events)});
  }
  const information=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/information$/);
  const consoleViewer=authority.canEnter||['super_admin','platform_admin'].includes(authority.account?.role);
  if(req.method==='GET'&&consoleViewer&&(url.pathname==='/api/volunteer/workflow/catalog'||information)){
   if(information){
    const id=decodeURIComponent(information[1]);
    const data=await (await ctx.getWorkflow()).information(id,authority.events);
    return ctx.json(res,200,{ok:true,...data});
   }
   const catalog=await observer.dependency('queue','catalog-projection',()=>ctx.getWorkflow().then(w=>w.catalog(authority.events)));
   const groups=projectEventGroups(catalog.events);
   const manageable=catalog.events.filter(row=>projectEventsFrom(groups,row).every(target=>authority.access(target).manage));
   let described=manageable;
   if(manageable.length&&ctx.approvalRouting)described=await displayRead(CATALOG_DESCRIBE_CLIENT,JSON.stringify(['catalog-describe',ctx.actor(session),manageable.map(row=>row._id).sort()]),()=>observer.dependency('queue','catalog-describe',()=>ctx.approvalRouting.describeForAuthority?ctx.approvalRouting.describeForAuthority(manageable,authority):ctx.approvalRouting.describe(manageable,ctx.actor(session))));
   const editable=new Map(described.map(row=>[row._id,row]));
   return ctx.json(res,200,{ok:true,lazyDetails:true,canManageActivities:authority.canEnter,events:catalog.events.map(row=>{
    const managed=editable.get(row._id);
    return managed?{...managed,groupId:activityGroupId(row),readOnly:false}:activityInformationView(row);
   })});
  }
  if(!authority.canEnter)return denyEntry();
 }
 if(mutating){
   if(!ctx.requireCsrf(req,res,session))return;
   if (req.headers.origin) {
     let trusted = false;
     try {
       const origin = new URL(req.headers.origin);
       trusted = origin.host === req.headers.host
         && ['http:', 'https:'].includes(origin.protocol);
     } catch {}

     if (!trusted) {
       return ctx.json(res, 403, {
         ok: false,
         code: 'origin_forbidden',
         message: '请求来源不受信任。',
       });
     }
   }
 }
 // Private drafts are not published event rows. Their service performs its own current-owner/scope checks.
 if(admin&&(url.pathname===workspaceDraftsRoot||url.pathname.startsWith(workspaceDraftsRoot+'/'))){
  return workspaceDraftRoutes(req,res,url,{...ctx,workspaceAuthority:authority},session);
 }
 if(authority||admin&&!mutating){
  const readBody=ctx.readJson;let bodyPromise;
  const originalJson=ctx.json;
  ctx={...ctx,readJson:request=>bodyPromise||=(readBody(request)),json:(response,status,payload,...args)=>{
   if(authority&&Array.isArray(payload?.events)){
    payload=authority.filter(payload);
    payload.events=payload.events.map(event=>({...event,managementAccess:authority.access(event)}));
   }
   if(!mutating&&Array.isArray(payload?.events))payload={...payload,events:withActivityGroupIds(payload.events)};
   return originalJson(response,status,payload,...args);
  }};
 }
 if(authority){
  const path=url.pathname.slice('/api/volunteer/workflow'.length);
  const target=path.match(/^\/(events|registrations|hours)\/([^/]+)(?:\/|$)/);
  if(path==='/events'&&req.method==='POST')authority.assertCreate(await ctx.readJson(req));
  else if(path==='/registrations/batch')await assertRecordAuthority(await ctx.getAuthorityBase(),authority,'registrations',(await ctx.readJson(req)).ids);
  else if(target){
   const id=decodeURIComponent(target[2]);
   if(target[1]==='events'){
    const current=authority.assertEvent(id);
    if(req.method==='PATCH'&&path===`/events/${target[2]}`){
     const body=await ctx.readJson(req);
     if(body.center!==(current?.['组织类别']||workflowConfig(current||{}).center))authority.assertCreate(body);
    }
   }else await assertRecordAuthority(await ctx.getAuthorityBase(),authority,target[1],[id]);
  }else if(path==='/directory'){
   if(url.searchParams.has('event'))authority.assertEvent(url.searchParams.get('event'));
  }else if(path==='/hours-supplement-directory'&&req.method==='GET'){
   // 补录选人由下方 hoursSupplementDirectory 按具体活动校验负责人/主席团权限，
   // 不能落到通用 assertGlobal 守卫，否则本项目负责人会被误报为缺少全范围角色。
  }else if(path==='/approval-routing'){
   if(mutating)authority.assertGlobal();
  }else if(!['','/catalog','/workspace','/overview-activity','/calendar'].includes(path))authority.assertGlobal();
 }
 if(publicList&&req.method==='GET'){const source=ctx.getPublicWorkflowData?null:await ctx.getWorkflow();const data=await(ctx.getPublicWorkflowData?ctx.getPublicWorkflowData():source.publicRead());return ctx.json(res,200,{ok:true,events:publicWorkflowEvents(data,source?.currentTime?.())});}
 if(admin){const routed=await approvalRoutingRoutes(req,res,url,ctx,session);if(routed!==false)return routed;}
 // Hours are independent of activity history, which may be slow or unavailable.
 if(student&&req.method==='GET'&&url.pathname==='/api/portal/workflow/hours'){
  const account=workflowParticipant(await ctx.getAccount(session));
  if(!account?.accountId)return ctx.json(res,403,{ok:false,message:'请先完成校园邮箱账号验证。'});
  // 会级时长来自独立 Base；上游取消或超时只标记该字段不可用，
  // 身份资料与页面仍可正常呈现，交由前端显式重试。
  let platformHours=null,hoursUnavailable=false;
  if(ctx.getVolunteerPlatformHours){try{platformHours=await ctx.getVolunteerPlatformHours(account);}catch(error){hoursUnavailable=true;console.warn('[portal/workflow/hours] upstream unavailable:',String(error?.code||error?.message||error).slice(0,90));}}
  return ctx.json(res,200,{ok:true,participant:{realName:account.realName||'',studentId:account.studentId||'',department:account.department||'',grade:account.grade||''},platformHours,hoursUnavailable});
 }
 const memberRead=req.method==='GET'&&url.pathname==='/api/portal/workflow/me';
 const workflow=await (memberRead?memberReadStage('initialize',()=>ctx.getWorkflow()):ctx.getWorkflow());
 const w=authority?new Proxy(workflow,{get(target,key){
  if(['read','overview','catalog','detail','mailStatusData'].includes(key))return async(...args)=>authority.filter(await target[key](...args));
  return target[key];
 }}):workflow;
 const scheduleRoute=await specialScheduleRoutes(req,res,url,ctx,w,authority);if(scheduleRoute!==false)return scheduleRoute;
 const registryRoute=await specialRegistryRoutes(req,res,url,ctx,w,session,authority);if(registryRoute!==false)return registryRoute;
 async function requireHoursReviewer(id,{submitted=false}={}){
  const details=await w.hoursSubmissionStatus(id,authority?.events);
  const sourceBlood=workflowConfig(details.event).source?.kind==='generated_blood'||scheduledSession(details.event)||Boolean(registryType(details.event));
  for(const event of details.events){
   authority?.assertEvent(event._id);
   if(ctx.approvalRouting)await assertHoursReviewAuthority(ctx.approvalRouting,event,ctx.actor(session));
   else if(session.role!=='super_admin')throw Object.assign(new Error('活动未配置指定审核人，请联系管理员'),{statusCode:403});
  }
  if(submitted&&!sourceBlood&&details.current.phase!=='submitted')throw Object.assign(new Error('请先由负责人处理完整名单并提交时长表'),{statusCode:409});
  return details;
 }
 async function assertHoursMonth(id,month){
  if(!month)return;
  const {event}=await w.hoursSubmissionStatus(id,authority?.events);
  if(workflowConfig(event).source?.kind==='generated_blood')return;
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!workflowConfig(event).blood||String(event['报名日期']).slice(0,7)!==month)throw Object.assign(new Error('请选择目标月份的献血车活动，不可跨活动月份操作'),{statusCode:400});
 }
 if(admin&&url.pathname==='/api/volunteer/workflow/hours-sync/year-base'){
  const account=await ctx.getAccount(session);if(account?.role!=='super_admin'||!isAccountActive(account)||account.emailVerified!==true)return ctx.json(res,403,{ok:false,message:'仅启用且已验证的超管可核对学年基数'});
  if(req.method==='GET')return ctx.json(res,200,{ok:true,result:await w.hoursYearBase(url.searchParams.get('key'))});
  if(req.method==='POST'){
   const body=await ctx.readJson(req);if(body.confirmed!==true||typeof body.key!=='string'||typeof body.token!=='string'||typeof body.reason!=='string'||Object.keys(body).some(key=>!['key','token','confirmed','reason','includedHours'].includes(key)))return ctx.json(res,400,{ok:false,message:'请核对历史基数并填写原因'});
   const result=await w.hoursYearBase(body.key,body,ctx.actor(session));await ctx.audit(req,session,'workflow.hours.year-base-confirm',body.key);ctx.queueHoursSync?.();return ctx.json(res,200,{ok:true,result});
  }
  return ctx.json(res,405,{ok:false,message:'请求方式无效'});
 }
 if(admin&&url.pathname==='/api/volunteer/workflow/hours-sync/revision'){
  const account=await ctx.getAccount(session);if(account?.role!=='super_admin'||!isAccountActive(account)||account.emailVerified!==true)return ctx.json(res,403,{ok:false,message:'仅启用且已验证的超管可确认时长修订'});
  if(req.method==='GET')return ctx.json(res,200,{ok:true,result:await w.hoursRevision(url.searchParams.get('key'))});
  if(req.method==='POST'){
   const body=await ctx.readJson(req);if(body.confirmed!==true||typeof body.key!=='string'||typeof body.token!=='string'||typeof body.reason!=='string'||Object.keys(body).some(key=>!['key','token','confirmed','reason','previousCreditedHours'].includes(key)))return ctx.json(res,400,{ok:false,message:'请核对修订差额并填写原因'});
   const result=await w.hoursRevision(body.key,body,ctx.actor(session));await ctx.audit(req,session,'workflow.hours.revision-confirm',body.key);ctx.queueHoursSync?.();return ctx.json(res,200,{ok:true,result});
  }
  return ctx.json(res,405,{ok:false,message:'请求方式无效'});
 }
 if(admin&&url.pathname==='/api/volunteer/workflow/hours-sync/acknowledge'){
  const account=await ctx.getAccount(session);if(account?.role!=='super_admin'||!isAccountActive(account)||account.emailVerified!==true)return ctx.json(res,403,{ok:false,message:'仅启用且已验证的超管可确认历史入账'});
  if(req.method==='GET')return ctx.json(res,200,{ok:true,result:await w.acknowledgeHoursCredit(url.searchParams.get('key'))});
  if(req.method==='POST'){const body=await ctx.readJson(req);if(body.confirmed!==true||typeof body.key!=='string'||typeof body.token!=='string'||Object.keys(body).some(k=>!['key','token','confirmed'].includes(k)))return ctx.json(res,400,{ok:false,message:'请确认已核对原汇总表中的本活动时长'});const result=await w.acknowledgeHoursCredit(body.key,body);await ctx.audit(req,session,'workflow.hours.existing-credit',body.key);return ctx.json(res,200,{ok:true,result});}
  return ctx.json(res,405,{ok:false,message:'请求方式无效'});
 }
 const requestList=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/attendance-requests$/);
 if(requestList&&req.method==='GET'){const store=await attendanceRequests();return ctx.json(res,200,{ok:true,requests:store.forEvent(decodeURIComponent(requestList[1]))});}
 if(admin&&url.pathname==='/api/volunteer/workflow/hours-sync'){
  const account=await ctx.getAccount(session);if(account?.role!=='super_admin'||!isAccountActive(account)||account.emailVerified!==true)return ctx.json(res,403,{ok:false,message:'仅启用且已验证的超管可操作全站时长同步'});
  if(req.method==='GET')return ctx.json(res,200,{ok:true,result:w.hoursSyncStatus()});
  if(req.method==='POST'){
   const body=await ctx.readJson(req);
   const keys=Object.keys(body||{});
   if(keys.some(key=>!['profiles','force','reason','keys'].includes(key)))return ctx.json(res,400,{ok:false,message:'同步参数无效'});
   if(body.profiles!==undefined&&typeof body.profiles!=='boolean')return ctx.json(res,400,{ok:false,message:'同步参数无效'});
   if(body.force!==undefined&&typeof body.force!=='boolean')return ctx.json(res,400,{ok:false,message:'同步参数无效'});
   if(body.force===true){
     // 「确认按本次入账」会跳过同名活动防重复提示，必须显式说明原因并留痕。
     // keys 为空表示整批放行（管理员中心兜底）；传 keys 时只放行这些明细。
     const reason=typeof body.reason==='string'?body.reason.trim():'';
     if(reason.length<5||reason.length>300)return ctx.json(res,400,{ok:false,message:'请填写 5–300 字的入账说明'});
     const keys=Array.isArray(body.keys)?body.keys.filter(key=>typeof key==='string'&&key).slice(0,50):[];
     const result=await w.synchronizeHours({manual:false,force:keys.length===0,forceKeys:new Set(keys),reason});
     await ctx.audit(req,session,'workflow.hours.force-post','hours-sync','success',{reason,keys:keys.length});
     return ctx.json(res,200,{ok:true,result});
   }
   const result=ctx.queueHoursSync?(ctx.queueHoursSync({manual:body.profiles===true}),{queued:true}):await w.synchronizeHours({manual:body.profiles===true});
   await ctx.audit(req,session,'workflow.hours.retry','hours-sync');
   return ctx.json(res,200,{ok:true,result});
  }
  return ctx.json(res,405,{ok:false,message:'请求方式无效'});
 }
 if(student){const readAccount=async()=>workflowParticipant(await ctx.getAccount(session));const account=await (memberRead?memberReadStage('account',readAccount):readAccount());if(!account?.accountId)return ctx.json(res,403,{ok:false,message:'请先完成校园邮箱账号验证。'});
   if(req.method==='GET'&&url.pathname==='/api/portal/workflow/me'){
   // 会级时长来自独立 Base，上游取消/超时不能把整个会员中心拖成 500：
   // 只标记该字段不可用，姓名、报名与签到记录照常返回。
   let platformHours=null,hoursUnavailable=false;
   if(ctx.getVolunteerPlatformHours){try{platformHours=await memberReadStage('hours',()=>ctx.getVolunteerPlatformHours(account));}catch{hoursUnavailable=true;}}
   const data=await memberReadStage('data',()=>w.memberRead());
   const requests=await memberReadStage('attendance',async()=>(await attendanceRequests()).forAccount(account.accountId));
   const payload=await memberReadStage('projection',()=>{const own=data.registrations.filter(row=>(row['账号ID']===account.accountId||account.emailVerified===true&&row['账号ID']===`manual:${account.studentId}`&&row['学号']===account.studentId&&row['姓名']===account.realName)&&registryType(data.events.find(e=>e['活动ID']===row['活动ID']))!=='component-donation').map(row=>publishedRosterRow(data.events.find(e=>e['活动ID']===row['活动ID']),row));const ownEvents=new Set(own.map(row=>row['活动ID']));const syncStatus=w.memberHoursSync?w.memberHoursSync(own):null;return {ok:true,attendanceRequests:requests,sync:{lastRunAt:syncStatus?.lastRunAt||null,nextAt:syncStatus?.nextAt||null,mode:'table_automation',label:'由 NJUTable 自动化更新'},participant:{missing:missingProfileFields(account),...(account.qualificationState?{qualificationState:account.qualificationState}:{}),realName:account.realName||'',email:account.email||'',campus:account.campus||'',studentId:account.studentId||'',department:account.department||'',grade:account.grade||''},registrations:own.map(row=>({eventId:data.events.find(e=>workflowConfig(e).sourceActivityIds?.includes(row['活动ID']))?._id||data.events.find(e=>e['活动ID']===row['活动ID'])?._id||'',code:row['报名ID'],date:row['报名日期'],slot:row['报名时段'],position:row['岗位'],status:row['报名状态'],entryStatus:row['录入状态'],...(w.hoursProgress?{hours:w.hoursProgress(row,data.ledger,data.events)}:{}),category:row['活动类型']?row['活动类别']:'',region:row['地区']||'',tableHours:row['志愿时长']===''||row['志愿时长']==null?null:Number(row['志愿时长']),remark:row['备注']||'',notes:row['注意事项']||'',result:row['报名状态']==='待筛选'?'名单确认中':registrationResult(row),leaveStatus:row['请假状态']||'',leaveAllowed:row['账号ID']===account.accountId&&registrationLeavePolicy(data.events.find(e=>e['活动ID']===row['活动ID']),row,{hasRecordedEvidence:data.ledger.some(l=>l['报名行ID']===row._id),reviewLocked:projectEvents(data.events,data.events.find(e=>e['活动ID']===row['活动ID'])||{}).some(e=>workflowConfig(e).runningReview?.status==='submitted')||hasRunningEntry(data,row._id)}).allowed,reason:row['处理说明']||'',leaveReason:row['请假原因']||'',absence:data.events.find(e=>e['活动ID']===row['活动ID'])?.bloodAbsences?.[row._id]?.reason||'',weekArchived:Boolean(workflowConfig(data.events.find(e=>e['活动ID']===row['活动ID'])||{}).bloodWeekArchive),attendanceOpen:row['账号ID']===account.accountId&&!data.events.find(e=>e['活动ID']===row['活动ID'])?.bloodAbsences?.[row._id]&&(w.attendanceOpen?.(data.events.find(e=>e['活动ID']===row['活动ID']),data.events,row)??attendanceOpen(data.events.find(e=>e['活动ID']===row['活动ID']),data.events)),attendanceSubmitted:Boolean(row['签到照片ID']),eventName:row['活动名称']||data.events.find(e=>e['活动ID']===row['活动ID'])?.['活动名称']||'',location:row['地点']||data.events.find(e=>e['活动ID']===row['活动ID'])?.['地点']||'',eventStatus:data.events.find(e=>e['活动ID']===row['活动ID'])?.['状态']||'',stopReason:data.events.find(e=>e['活动ID']===row['活动ID'])?.['停点说明']||'',blood:Boolean(workflowConfig(data.events.find(e=>e['活动ID']===row['活动ID'])||{}).blood),ordinary:ordinaryConfig(data.events.find(e=>e['活动ID']===row['活动ID'])||{})})),ledger:data.ledger.filter(row=>row['账号ID']===account.accountId&&!isWorkspaceHoursRow(row)).map(row=>({status:row['状态'],serviceHours:Number(row['服务时长']),trainingHours:Number(row['培训时长']),travelHours:Number(row['交通时长'])})),profile:(()=>{const p=data.profiles.find(row=>row['账号ID']===account.accountId);return p?{serviceHours:String(p['明细摘要']||'').startsWith('hours-v2:')?Math.max(0,Number(p['志愿时长'])-Number(p['培训时长']||0)-Number(p['交通时长']||0)):Number(p['志愿时长']),totalHours:Number(p['志愿时长']),trainingHours:Number(p['培训时长']),travelHours:Number(p['交通时长'])}:null;})(),platformHours,hoursUnavailable,events:data.events.filter(row=>ownEvents.has(row['活动ID'])).map(row=>({activityId:row['活动ID'],name:row['活动名称']}))};});
   return ctx.json(res,200,payload);}
   if(req.method==='GET'&&url.pathname==='/api/portal/workflow/wishlist')return ctx.json(res,200,{ok:true,wishlist:await (await ctx.getWishlist()).own(account)});
   const wish=url.pathname.match(/^\/api\/portal\/workflow\/events\/([^/]+)\/wishlist$/);
   if(wish&&['POST','DELETE'].includes(req.method)){const service=await ctx.getWishlist();await service[req.method==='POST'?'subscribe':'unsubscribe'](decodeURIComponent(wish[1]),account);return ctx.json(res,200,{ok:true});}
   const match=url.pathname.match(/^\/api\/portal\/workflow\/events\/([^/]+)\/register$/);
   if(req.method==='POST'&&match){const body=await ctx.readJson(req);if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['replacement','consent'].includes(key))||(body.replacement!==undefined&&typeof body.replacement!=='boolean'))return ctx.json(res,400,{ok:false,message:'报名资料由已验证账号自动获取，请勿提交身份覆盖字段。'});if(body.consent!==true)return ctx.json(res,400,{ok:false,message:'请先阅读并确认参与须知。'});const missing=missingProfileFields(account);if(missing.length)return ctx.json(res,400,{ok:false,code:'profile_incomplete',missing,message:'请先在会员中心补全：'+missing.join('、')+'。'});const result=await w.register(decodeURIComponent(match[1]),account,body);if(result['报名状态']==='已确认')notifyDecisions(ctx,[{kind:'confirm',id:result._id}]);await ctx.audit(req,session,'workflow.registration.create',result._id);return ctx.json(res,201,{ok:true,result:{code:result['报名ID'],status:result['报名状态']==='已确认'?'报名成功':'待确认'},message:result['报名状态']==='已确认'?'报名成功。':'已提交报名，等待名单确认。'});}
   const action=url.pathname.match(/^\/api\/portal\/workflow\/registrations\/([^/]+)\/(leave|attendance|photo|attendance-request)$/);
   if(action){const code=decodeURIComponent(action[1]);const row=await w.ownRegistration(code,account);
     if(req.method==='GET'&&action[2]==='photo')return sendPhoto(res,row['签到照片ID']);
     if(req.method==='POST'&&action[2]==='leave'){const body=await ctx.readJson(req);const result=await w.requestLeave(code,account,body.reason);if(result?.autoApproved)notifyDecisions(ctx,[{kind:'leave',id:result.id,...result.notificationDecision}]);return ctx.json(res,200,{ok:true,result,message:result?.autoApproved?'请假已自动批准。':'请假已提交，等待审批。'});}
     if(action[2]==='attendance-request'){
       const store=await attendanceRequests(),registrationCode=row['报名ID']||code;
       if(req.method==='GET')return ctx.json(res,200,{ok:true,request:store.forRegistration(registrationCode)});
       if(req.method==='POST'){
         const body=await ctx.readJson(req),reason=typeof body?.reason==='string'?body.reason.trim():'';
         if(!reason||reason.length>300)return ctx.json(res,400,{ok:false,message:'请填写补签说明'});
         if(row['报名状态']!=='已确认'||row['签到照片ID'])return ctx.json(res,409,{ok:false,message:'当前报名不能提交补签申请'});
         const entry=store.submit({registrationCode,eventId:row['活动ID'],accountId:account.accountId,studentId:account.studentId,reason});
         await ctx.audit(req,session,'workflow.attendance.request',registrationCode);
         return ctx.json(res,200,{ok:true,request:entry});
       }
     }
     if (req.method === 'POST' && action[2] === 'attendance') {
       const data=await w.read();if(rosterReview(data.events.find(e=>e['活动ID']===row['活动ID']))?.phase==='publishing')return ctx.json(res,409,{ok:false,message:'名单正在提交，请稍后再试。'});
       if (
         row['报名状态'] !== '已确认' || row['请假状态']==='待审批'
         || row['签到照片ID']
         || row['请假状态'] === '待审批'
       ) {
         return ctx.json(res, 409, {
           ok: false,
           message: '当前报名不能提交签到。',
         });
       }

       const result = await submitAttendancePhoto(req, {
         submit: photoId => w.submitAttendance(code, account, photoId),
         context: evidenceContext(row, code, data.events),
       });
       return ctx.json(res, 200, { ok: true, result });
     }
   }
   return ctx.json(res,404,{ok:false,message:'流程接口不存在'});
 }
 if(admin){
   const describe=events=>authority&&ctx.approvalRouting.describeForAuthority?ctx.approvalRouting.describeForAuthority(events,authority):ctx.approvalRouting.describe(events,ctx.actor(session));
   const registrationDownload=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/registration-export$/);
   if(registrationDownload&&['GET','HEAD'].includes(req.method)){
    const id=decodeURIComponent(registrationDownload[1]);
    if(authority)authority.assertEvent(id);
    const file=await w.registrationTemplate(id,ctx.actor(session),authority?.events,url.searchParams.has('weeks')?url.searchParams.get('weeks').split(','):undefined);
    await ctx.audit(req,session,'workflow.registrations.export',id);
    res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="registrations.xlsx"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,'Content-Length':file.buffer.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    res.end(req.method==='HEAD'?undefined:file.buffer);return;
   }
   if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/overview-activity'){const result=await w.activityOverview();return ctx.json(res,200,{ok:true,result});}
   if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/calendar')return ctx.json(res,200,{ok:true,...await w.calendar()});
   if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/catalog'){const data=await observer.dependency('queue','catalog-projection',()=>w.catalog(authority?.events));if(ctx.approvalRouting)data.events=await describe(data.events);return ctx.json(res,200,{ok:true,...data});}
   // 聚合端点：一次返回目录与选中活动的详情，消除前端 catalog → detail 的串行瀑布。
   // Compatibility aggregate: the console currently keeps catalog-first
   // rendering and loads details separately. Keep this endpoint stable for
   // callers that already depend on it, without presenting it as the default
   // first-paint path.
   if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/workspace'){
     const data=await w.catalog(authority?.events);
     if(ctx.approvalRouting)data.events=await describe(data.events);
     const target=url.searchParams.get('event');
     const chosen=target?data.events.find(e=>e._id===target||e['活动ID']===target):null;
     if(chosen){
       let detail=await w.detail(chosen._id,authority?.events);
       if(ctx.approvalRouting)detail.events=await describe(detail.events);
       // 顶层 payload 由 ctx.json 统一过滤；详情里的活动集合需要在这里先过滤一次。
       if(authority)detail=authority.filter(detail);
       data.detail={...detail,events:withActivityGroupIds(detail.events)};
     }
     return ctx.json(res,200,{ok:true,...data});
   }
   const contactMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/registration-contact$/);
   if(contactMatch&&['GET','PATCH'].includes(req.method)){
     const id=decodeURIComponent(contactMatch[1]),actor=ctx.actor(session),isSuper=session.role==='super_admin';
     if(req.method==='GET')return ctx.json(res,200,{ok:true,result:await w.registrationContact(id,actor,isSuper)});
     const result=await w.saveRegistrationContact(id,await ctx.readJson(req),actor,isSuper);await ctx.audit(req,session,'workflow.event.registration-contact',id);return ctx.json(res,200,{ok:true,result});
   }
   const adminInfo=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/admin-information$/);
   if(adminInfo){
    const account=ctx.getAccount?await ctx.getAccount(session):authority?.account;
    if(account?.role!=='super_admin'||!isAccountActive(account)||account.emailVerified!==true)throw Object.assign(new Error('仅启用且已验证的超级管理员可以修改活动信息'),{statusCode:403});
    const id=decodeURIComponent(adminInfo[1]);
    if(req.method==='GET')return ctx.json(res,200,{ok:true,...await w.adminInformation(id)});
    if(req.method==='PATCH'){const result=await w.adminInformation(id,await ctx.readJson(req));await ctx.audit(req,session,'workflow.event.admin-information',id);return ctx.json(res,200,{ok:true,result});}
    return ctx.json(res,405,{ok:false,message:'不支持此操作'});
   }
   const detailMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/detail$/);
   if(req.method==='GET'&&detailMatch){
     const id=decodeURIComponent(detailMatch[1]),actor=ctx.actor(session);
     const {editEligibility,...data}=await w.detail(id,authority?.events,{editActor:actor});
     if(ctx.approvalRouting)data.events=await describe(data.events);
     if(w.workspaceEditEligibility||w.canEditWorkspace)data.events=await Promise.all(data.events.map(async event=>{
       const eligibility=event._id!==id?{allowed:false,reason:''}:editEligibility||
         (w.workspaceEditEligibility?await w.workspaceEditEligibility(id,actor,authority?.events):{allowed:Boolean(await w.canEditWorkspace(id,actor,authority?.events)),reason:''});
       return {...event,approvalAccess:{...event.approvalAccess,canEditInformation:eligibility.allowed,canEditReason:eligibility.reason||''}};
     }));
     return ctx.json(res,200,{ok:true,...data,displayNames:activityDisplayNames(data.events,ctx.realNameForRef)});
   }
   // 批量邮件状态：多场次项目一次取回，避免逐场次重复读取整份流程数据。
   if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/mail-status'){
    const ids=[...new Set((url.searchParams.get('ids')||'').split(',').map(value=>value.trim()).filter(Boolean))];
    if(!ids.length)return ctx.json(res,400,{ok:false,message:'缺少活动标识'});
    if(ids.length>50)return ctx.json(res,400,{ok:false,message:'一次查询的场次过多'});
    // Per-event authority: an unauthorised id is reported missing, never a whole-request failure.
    const authorized=[];
    for(const id of ids){try{authority?.assertEvent?.(id);authorized.push(id);}catch{/* missing below */}}
    const unauthorized=ids.filter(id=>!authorized.includes(id));
    try{
      const {items,missing}=await mailStatusForEvents(ctx,w,authorized,authority?.events);
      return ctx.json(res,200,{ok:true,items,missing:[...missing,...unauthorized]});
    }catch{
      // A degraded read must not surface as a server error nor imply delivery failure.
      return ctx.json(res,200,{ok:true,items:[],missing:ids,degraded:true});
    }
   }
   const changed=await activityChangeRoutes(req,res,url,ctx,w,session);if(changed!==false)return changed;
   const extended=await managementRoutes(req,res,url,ctx,w,session,authority?.events);if(extended!==false)return extended;
   const restoration=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/workspace-restoration$/);
   if(restoration){
    const id=decodeURIComponent(restoration[1]),actor=ctx.actor(session);
    if(req.method==='GET')return ctx.json(res,200,{ok:true,result:await w.workspaceRestoration(id,actor)});
    if(req.method==='POST'){const result=await w.restoreWorkspace(id,await ctx.readJson(req),actor);await ctx.audit(req,session,'workflow.workspace.restore-event',id);return ctx.json(res,200,{ok:true,result});}
    return ctx.json(res,405,{ok:false,message:'请求方式无效'});
   }
   const removal=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/workspace-removal$/);
   if(removal){
    const id=decodeURIComponent(removal[1]),actor=ctx.actor(session);
    if(req.method==='GET')return ctx.json(res,200,{ok:true,result:await w.workspaceRemoval(id,actor)});
    if(req.method==='POST'){const result=await w.removeWorkspace(id,await ctx.readJson(req),actor);
     // 时长明细被清掉后，汇总表与个人主页仍停在旧值：排一次重算，不阻塞本次响应。
     if(result?.purged?.accounts?.length)ctx.queueHoursSync?.({manual:true});
     await ctx.audit(req,session,'workflow.workspace.remove-event',id);return ctx.json(res,200,{ok:true,result});}
    return ctx.json(res,405,{ok:false,message:'请求方式无效'});
   }
   const manualParticipant=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/hours-participants$/);
   if(manualParticipant){
    if(req.method!=='POST')return ctx.json(res,405,{ok:false,message:'仅支持添加人员'});
    const id=decodeURIComponent(manualParticipant[1]);await requireHoursReviewer(id);
    const body=await ctx.readJson(req),input=manualHoursInput(body);authority?.assertEvent(input.eventId);
    await assertHoursMonth(id,body.month);
    const target=await w.hoursSubmissionStatus(input.eventId,authority?.events);
    if(ctx.approvalRouting)await assertHoursReviewAuthority(ctx.approvalRouting,target.event,ctx.actor(session));
    else if(session.role!=='super_admin')return ctx.json(res,403,{ok:false,message:'当前账号不能补录时长人员'});
    const participant=ctx.resolveHoursParticipant?await ctx.resolveHoursParticipant(input):undefined;
    const result=await w.addHoursParticipant(id,body,ctx.actor(session),participant);
    await ctx.audit(req,session,'workflow.hours.add-participant',id);return ctx.json(res,200,{ok:true,result});
   }
   const postingStatus=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/hours-posting$/);
   if(postingStatus){
     const id=decodeURIComponent(postingStatus[1]);
     authority?.assertEvent(id);
     if(req.method==='GET')return ctx.json(res,200,{ok:true,result:w.hoursPostingStatusFor(id)});
     if(req.method==='POST'){
       const account=await ctx.getAccount(session);
       if(account?.role!=='super_admin'||!isAccountActive(account)||account.emailVerified!==true)return ctx.json(res,403,{ok:false,message:'仅超管可以确认入账'});
       const body=await ctx.readJson(req);
       const keys=Array.isArray(body?.keys)?[...new Set(body.keys.filter(key=>typeof key==='string'&&key))]:[];
       if(keys.length>100)return ctx.json(res,400,{ok:false,message:'每次最多处理 100 条明细'});
       if(!keys.length)return ctx.json(res,400,{ok:false,message:'请选择要处理的入账明细'});
       if(body.action==='admit'){
         const reason=typeof body.reason==='string'?body.reason.trim():'';
         if(reason.length<5||reason.length>300)return ctx.json(res,400,{ok:false,message:'请填写 5–300 字的入账说明'});
         const result=await w.admitHoursPosting(id,keys,reason);
         await ctx.audit(req,session,'workflow.hours.admit',id,'success',{reason,keys:keys.length});
         return ctx.json(res,200,{ok:true,result});
       }
       if(body.action==='skip'){
         const result=await w.skipHoursPosting(id,keys);
         await ctx.audit(req,session,'workflow.hours.skip',id,'success',{keys:keys.length});
         ctx.queueHoursSync?.();
         return ctx.json(res,200,{ok:true,result});
       }
       return ctx.json(res,400,{ok:false,message:'操作类型无效'});
     }
     return ctx.json(res,405,{ok:false,message:'请求方式无效'});
   }
   const finalHours=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/final-hours(?:-(export|download|mail|participants))?$/);
   if(finalHours){
    const id=decodeURIComponent(finalHours[1]),action=finalHours[2]||'review',actor=ctx.actor(session);
    if(req.method==='POST'&&action==='participants'){
     const sheet=await w.finalHours(id,actor,authority?.events);if(!sheet.canEdit)return ctx.json(res,403,{ok:false,message:'当前账号不能补录最终时长人员'});
     const body=await ctx.readJson(req),input=manualHoursInput(body);authority?.assertEvent(input.eventId);
     const participant=ctx.resolveHoursParticipant?await ctx.resolveHoursParticipant(input):undefined;
     const result=await w.addFinalHoursParticipant(id,body,actor,participant);await ctx.audit(req,session,'workflow.final-hours.add-participant',id);return ctx.json(res,200,{ok:true,result});
    }
    if(req.method==='GET'&&action==='review'){const result=await w.finalHours(id,actor,authority?.events);const data=await w.detail(id,authority?.events);const ids=new Set((result.rows||[]).flatMap(row=>row.memberIds||[row.id]));result.hoursProgress=(data.registrations||[]).filter(row=>ids.has(row._id)).map(row=>({name:row['姓名'],studentId:row['学号'],date:row['报名日期'],slot:row['报名时段'],...(w.hoursProgress?w.hoursProgress(row,data.ledger,data.events):{})}));return ctx.json(res,200,{ok:true,result});}
    if(['GET','HEAD'].includes(req.method)&&action==='download'){
     const file=await w.downloadFinalHours(id,actor);res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="activity-hours.xlsx"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,'Content-Length':file.buffer.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:file.buffer);return;
    }
    if(req.method==='PATCH'&&action==='review'||req.method==='POST'&&['export','mail'].includes(action)){
     const body=await ctx.readJson(req),allowed=action==='review'?['token','items']:action==='export'?['token']:[];
     if(Object.keys(body).some(key=>!allowed.includes(key)))return ctx.json(res,400,{ok:false,message:'最终时长表字段无效'});
     let result;
     if(action==='review')result=await w.saveFinalHours(id,body,actor);
     if(action==='export'){
      result=await w.exportFinalHours(id,body,actor);
      if(ctx.queueHoursSync)ctx.queueHoursSync();
      if(ctx.queueFinalHoursMail)ctx.queueFinalHoursMail();
      else if(ctx.sendHoursMail)try{await w.deliverFinalHours(id,actor,ctx.sendHoursMail);}catch{/* Export is committed even when delivery must reconcile. */}
     }
     if(action==='mail')result=await w.deliverFinalHours(id,actor,ctx.sendHoursMail||(()=>Promise.resolve({ok:false})));
     await ctx.audit(req,session,`workflow.final-hours.${action}`,id);return ctx.json(res,200,{ok:true,result});
    }
    return ctx.json(res,405,{ok:false,message:'请求方式无效'});
   }
   // ——— 人员补录：负责人（本活动）发起，主席团确认后计入导出 ———
   const hoursSupplement=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/hours-supplement(?:-(confirm|revoke))?$/);
   if(hoursSupplement){
    const id=decodeURIComponent(hoursSupplement[1]),action=hoursSupplement[2]||'',actor=ctx.actor(session);
    if(req.method==='GET'&&!action)return ctx.json(res,200,{ok:true,result:await w.hoursSupplementList(id,actor)});
    if(req.method==='POST'&&!action){
     const body=await ctx.readJson(req),input=manualHoursInput(body);
     authority?.assertEvent(input.eventId);
     const participant=ctx.resolveHoursParticipant?await ctx.resolveHoursParticipant(input):undefined;
     const result=await w.addSupplement(id,body,actor,participant);
     await ctx.audit(req,session,'workflow.hours.supplement.add',id,{eventId:input.eventId,studentId:input.studentId});
     return ctx.json(res,200,{ok:true,result});
    }
    if(req.method==='POST'&&['confirm','revoke'].includes(action)){
     const body=await ctx.readJson(req);
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='rowId')||typeof body.rowId!=='string'||!body.rowId)return ctx.json(res,400,{ok:false,message:'请选择要处理的补录记录'});
     const result=action==='confirm'?await w.confirmSupplement(id,body,actor):await w.revokeSupplement(id,body,actor);
     await ctx.audit(req,session,`workflow.hours.supplement.${action}`,id,{rowId:body.rowId,...(result.selfReview?{selfReview:true}:{})});
     return ctx.json(res,200,{ok:true,result});
    }
    return ctx.json(res,405,{ok:false,message:'请求方式无效'});
   }
   // 补录选人：只检索已注册且启用的平台账号；未注册的人没有检索源，也就不能补录。
   if(url.pathname==='/api/volunteer/workflow/hours-supplement-directory'&&req.method==='GET'){
    const eventId=String(url.searchParams.get('event')||'').trim();
    if(!eventId)return ctx.json(res,400,{ok:false,message:'请指定活动'});
    // 用补录入口同时做鉴权与状态校验，顺带确认这个账号确实能给该活动补录。
    await w.hoursSupplementDirectory(decodeURIComponent(eventId),ctx.actor(session));
    const q=String(url.searchParams.get('q')||'').trim().toLowerCase();
    if(q.length<2)return ctx.json(res,200,{ok:true,items:[]});
    const accounts=ctx.getDirectory?await ctx.getDirectory():[];
    const items=accounts.filter(account=>isAccountActive(account)).filter(account=>{
     const name=String(account.realName||account.label||'').toLowerCase(),studentId=String(account.studentId||'');
     return name.includes(q)||studentId.includes(q);
    }).slice(0,20).map(account=>({accountId:account.accountId||account.username,name:account.realName||account.label||account.username,studentId:account.studentId||'',department:account.department||''}));
    return ctx.json(res,200,{ok:true,items});
   }
   const running=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/running-(review|import|preview|submit|template|reopen)$/);
   if(running){
    const id=decodeURIComponent(running[1]),action=running[2],actor=ctx.actor(session);
    if(['GET','HEAD'].includes(req.method)&&action==='template'){
     const file=await w.runningTemplate(id,actor,authority?.events);
     res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="running-template.xlsx"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,'Content-Length':file.buffer.length,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
     res.end(req.method==='HEAD'?undefined:file.buffer);return;
    }
    if(req.method==='GET'&&action==='review')return ctx.json(res,200,{ok:true,result:await w.runningReview(id,actor,authority?.events)});
    if((req.method==='PATCH'&&['review','reopen'].includes(action))||(req.method==='POST'&&['import','preview','submit'].includes(action))){
     // 初审一次性提交整份名单：献血周 16 场次约 384 条，序列化后接近 90KB，超过默认 64KB 上限。
     // 上传时长表的 body 是 40KB 以内的 base64，继续沿用默认限制。
     const body=await ctx.readJson(req,action==='import'?undefined:RUNNING_REVIEW_BODY_LIMIT),allowed=action==='import'?['name','bytes']:action==='submit'?['token','items','previewToken']:action==='reopen'?['reason']:['token','items'];
     if(Object.keys(body).some(key=>!allowed.includes(key)))return ctx.json(res,400,{ok:false,message:'时长初审字段无效'});
     let result;
     if(action==='import'){
      const access=await w.runningReview(id,actor,authority?.events);if(!access.canRecord)return ctx.json(res,403,{ok:false,message:access.canRecordReason||'仅本项目负责人或本地区主席团可以上传时长表'});
      result=await w.importRunningReview(id,await parseRunningFile(body),actor);
     }else result=await w[({review:'saveRunningReview',preview:'previewRunningReview',submit:'submitRunningReview',reopen:'reopenRunningReview'})[action]](id,body,actor);
     if(['review','submit'].includes(action))await ctx.audit(req,session,`workflow.running-${action}`,id);
     if(action==='reopen')await ctx.audit(req,session,'workflow.running-reopen',id,{reason:body.reason});
     return ctx.json(res,200,{ok:true,result});
    }
    return ctx.json(res,405,{ok:false,message:'请求方式无效'});
   }
   async function validateOwners(body){if(!body?.coOwners?.length)return body;const directory=ctx.getDirectory?await ctx.getDirectory():[];if(!Array.isArray(body.coOwners)||body.coOwners.some(id=>!directory.some(a=>(a.accountId||a.username)===id&&isAccountActive(a)&&(authority?a.organization?.verified:hasPermission(a,'events')))))throw Object.assign(new Error('请选择目录中的有效负责人'),{statusCode:400});return body;}
   const ownersMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/owners$/);
   if(ownersMatch&&req.method==='GET')return ctx.json(res,200,{ok:true,...await w.getOwners(decodeURIComponent(ownersMatch[1]))});
   if(ownersMatch&&req.method==='PATCH'){
     const id=decodeURIComponent(ownersMatch[1]);
     const body=await ctx.readJson(req);await validateOwners({...body,coOwners:[...(body.coOwners||[]),...(body.primary?[body.primary]:[])]});
     await w.setOwners(id,body,ctx.actor(session));
     await ctx.audit(req,session,'workflow.events.owners',id);
     return ctx.json(res,200,{ok:true});
   }
   const members=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/members$/);
   if(req.method==='GET'&&members)return ctx.json(res,200,{ok:true,...await w.members(decodeURIComponent(members[1]),url.searchParams.get('month'))});
   const absence=url.pathname.match(/^\/api\/volunteer\/workflow\/registrations\/([^/]+)\/blood-absence$/);
   if(req.method==='POST'&&absence){const id=decodeURIComponent(absence[1]),body=await ctx.readJson(req);const result=await w.markBloodAbsence(id,ctx.actor(session),body.reason);await ctx.audit(req,session,'workflow.blood.absence',id);return ctx.json(res,200,{ok:true,result});}
   const supplement=url.pathname.match(/^\/api\/volunteer\/workflow\/registrations\/([^/]+)\/attendance-supplement$/);
   if(req.method==='POST'&&supplement){const id=decodeURIComponent(supplement[1]);const snapshot=await w.read();const target=snapshot.registrations.find(r=>r._id===id);const result=await submitAttendancePhoto(req,{submit:photoId=>w.supplementAttendance(id,ctx.actor(session),photoId),context:evidenceContext(target,id,snapshot.events)});await ctx.audit(req,session,'workflow.attendance.supplement',id);return ctx.json(res,200,{ok:true,result});}
   const weekDownload=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/blood-week-download$/);
   if(['GET','HEAD'].includes(req.method)&&weekDownload){const draft=await w.downloadArchivedBloodWeek(decodeURIComponent(weekDownload[1]),ctx.actor(session));return sendHoursWorkbook(res,draft,`${draft.eventName}-最终时长表.xlsx`);}
   const weekArchive=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/blood-week-archive$/);
   if(req.method==='POST'&&weekArchive){const id=decodeURIComponent(weekArchive[1]);await requireHoursReviewer(id);const result=await w.archiveBloodWeek(id,ctx.actor(session));await ctx.audit(req,session,'workflow.blood-week.archive',id);return ctx.json(res,200,{ok:true,result});}
   const attendanceDetail=url.pathname.match(/^\/api\/volunteer\/workflow\/registrations\/([^/]+)\/attendance-detail$/);
   if(req.method==='GET'&&attendanceDetail)return ctx.json(res,200,{ok:true,...await w.attendanceDetail(decodeURIComponent(attendanceDetail[1]),authority?.events)});
   if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow'){const data=await w.overview();if(ctx.approvalRouting)data.events=authority&&ctx.approvalRouting.describeForAuthority?await ctx.approvalRouting.describeForAuthority(data.events,authority):await ctx.approvalRouting.describe(data.events,ctx.actor(session),session.role);return ctx.json(res,200,{ok:true,...data,testOnly:w.mode!=='production'});}
   const reviewMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/(hours-review|hours-export|attendance-batch|hours-approve|hours-edit)$/);
   const sheetMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/(hours-sheet|submit-hours|return-hours|hours-absence)$/);
   if(sheetMatch){
    const id=decodeURIComponent(sheetMatch[1]),action=sheetMatch[2];
    if(req.method==='GET'&&action==='hours-sheet'){
     const state=await w.hoursSubmissionStatus(id,authority?.events);
     return ctx.json(res,200,{ok:true,submission:state.current,required:state.required.length,complete:state.complete,pending:state.pending.map(row=>({id:row._id,name:row['姓名']}))});
    }
    if(req.method==='POST'&&action!=='hours-sheet'){
     const body=await ctx.readJson(req),allowed=action==='hours-absence'?['revision','registrationId','reason']:action==='return-hours'?['revision','reason']:['revision'];
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!allowed.includes(key))||!Number.isSafeInteger(body.revision)||body.revision<0)return ctx.json(res,400,{ok:false,message:'请刷新时长表后再操作'});
     if(action==='return-hours')await requireHoursReviewer(id,{submitted:true});
     const result=action==='submit-hours'?await w.submitHoursSheet(id,body.revision,ctx.actor(session)):action==='return-hours'?await w.returnHoursSheet(id,body.revision,body.reason,ctx.actor(session)):await w.markHoursAbsence(id,body.registrationId,body.reason,body.revision,ctx.actor(session));
     // 提交后通知审核人、退回后通知负责人：两件事都得在写库之后，且失败不影响本次结果。
     try{
      if(action==='submit-hours'&&ctx.notifyHoursSheet)ctx.notifyHoursSheet('submitted',id,ctx.actor(session));
      if(action==='return-hours'&&ctx.notifyHoursSheet)ctx.notifyHoursSheet('returned',id,ctx.actor(session),body.reason);
     }catch{/* 通知是副作用：已经落库的提交/退回不能因为发信失败而报错 */}
     if(ctx.queueHoursSync&&['hours-approve','approve'].includes(action))ctx.queueHoursSync();await ctx.audit(req,session,`workflow.${action}`,id);return ctx.json(res,200,{ok:true,result});
    }
   }
   if(reviewMatch){
     const id=decodeURIComponent(reviewMatch[1]),action=reviewMatch[2];
     if(['GET','HEAD'].includes(req.method))await assertHoursMonth(id,url.searchParams.get('month'));
     if(req.method==='GET'&&action==='hours-review')return ctx.json(res,200,{ok:true,...await w.reviewDraft(id,url.searchParams.get('month'))});
     if(['GET','HEAD'].includes(req.method)&&action==='hours-export'){
       await requireHoursReviewer(id);
       const draft=await w.exportDraft(id,url.searchParams.get('month'));
       if(req.method==='HEAD'){
         res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
         return res.end();
       }
       await ctx.audit(req,session,'workflow.hours.export',id);
       return sendHoursWorkbook(res,draft,`${draft.eventName}-志愿时长录入表.xlsx`);
     }
     if(req.method==='POST'&&['attendance-batch','hours-approve','hours-edit'].includes(action)){
       if(action!=='attendance-batch')await requireHoursReviewer(id,{submitted:true});
       const body=await ctx.readJson(req);
       if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['items',...(action==='attendance-batch'?[]:['month'])].includes(key)))return ctx.json(res,400,{ok:false,message:'批量操作字段无效'});
       await assertHoursMonth(id,body.month);
       const result=action==='attendance-batch'?await w.attendanceBatch(id,body.items,ctx.actor(session)):await w[action==='hours-edit'?'editReview':'approveBatch'](id,body.items,ctx.actor(session),session.role,body.month);
       if(action==='attendance-batch'&&Array.isArray(body.items)&&body.items.some(item=>item.attendanceConfirmation?.confirmed===true)){
         const snapshot=await w.read(),store=await attendanceRequests(),actor=ctx.actor(session);
         for(const item of body.items.filter(entry=>entry.attendanceConfirmation?.confirmed===true)){
           const target=snapshot.registrations.find(r=>r._id===item.id);
           if(target?.['报名状态']==='已签到'&&target['报名ID'])store.decide(target['报名ID'],ATTENDANCE_REQUEST_STATUS.approved,actor);
         }
       }
       if(ctx.queueHoursSync&&['hours-approve','approve'].includes(action))ctx.queueHoursSync();await ctx.audit(req,session,`workflow.${action}`,id);
       return ctx.json(res,200,{ok:true,...result});
     }
   }
   const returnMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/hours\/([^/]+)\/return$/);
   if(req.method==='POST'&&returnMatch){
     const body=await ctx.readJson(req),id=decodeURIComponent(returnMatch[1]);
     const source=(await w.read()).ledger.find(row=>row._id===id);if(!source)return ctx.json(res,404,{ok:false,message:'时长不存在'});
     const sheet=await requireHoursReviewer(source['活动ID'],{submitted:true});
     if(workflowConfig(sheet.event).source?.kind==='generated_blood')await w.returnHours(id,ctx.actor(session),session.role,body.reason,body.expectedDigest);
     else{
      if(body.expectedDigest!==source['核对摘要'])return ctx.json(res,409,{ok:false,message:'明细已改变，请刷新后退回整份时长表'});
      await w.returnHoursSheet(source['活动ID'],sheet.current.revision,body.reason,ctx.actor(session));
     }
     await ctx.audit(req,session,'workflow.hours.return',id);return ctx.json(res,200,{ok:true});
   }
   const positions=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/positions$/);
   if(url.pathname==='/api/volunteer/workflow/blood-schedule-source'){
     if(req.method!=='GET')return ctx.json(res,405,{ok:false,message:'排班模板仅支持读取，请在底表维护自动化规则'});
     return ctx.json(res,200,{ok:true,result:await w.bloodScheduleSource()});
   }
   // 献血车周次自动化：只读总览、手动生成下一周次、配置自动发布与定时发布时间。
   if(url.pathname==='/api/volunteer/workflow/blood-week'){
     if(req.method!=='GET')return ctx.json(res,405,{ok:false,message:'周次自动化总览仅支持读取'});
     return ctx.json(res,200,{ok:true,result:await w.bloodWeekStatus()});
   }
   if(url.pathname==='/api/volunteer/workflow/blood-week/settings'&&req.method==='PATCH'){
     const body=await ctx.readJson(req);
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['autoGenerate','generateWeekday','generateHour','generateMinute','autoPublish','publishWeekday','publishHour','publishMinute'].includes(key)))return ctx.json(res,400,{ok:false,message:'自动排班设置字段无效'});
     const {settings}=await w.bloodWeekSettings(body,ctx.actor(session));
     await ctx.audit(req,session,'workflow.blood-week.settings','blood-week',{settings});
     return ctx.json(res,200,{ok:true,result:{settings}});
   }
   if(url.pathname==='/api/volunteer/workflow/blood-week/publish'&&req.method==='POST'){
     const body=await ctx.readJson(req);
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['monday','publishAt'].includes(key))||!body.monday)return ctx.json(res,400,{ok:false,message:'请选择要调整发布时间的周次'});
     const result=await w.bloodWeekPublish({monday:body.monday,publishAt:body.publishAt??null,actor:ctx.actor(session)});
     await ctx.audit(req,session,'workflow.blood-week.publish',result.monday,{publishAt:result.publishAt});
     return ctx.json(res,200,{ok:true,result});
   }
   if(url.pathname==='/api/volunteer/workflow/blood-week/generate'&&req.method==='POST'){
     const body=await ctx.readJson(req);
     if(body&&(typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['monday','templateMonday','publishAt','weeksAhead'].includes(key))))return ctx.json(res,400,{ok:false,message:'生成参数无效'});
     const result=await w.generateBloodWeek({...(body||{}),actor:ctx.actor(session)});
     await ctx.audit(req,session,'workflow.blood-week.generate',result.monday,{rows:result.rows,publishAt:result.publishAt});
     return ctx.json(res,201,{ok:true,result});
   }
   if(req.method==='GET'&&positions)return ctx.json(res,200,{ok:true,positions:await w.positions(decodeURIComponent(positions[1]))});
   if(req.method==='POST'&&url.pathname==='/api/volunteer/workflow/registrations/batch'){
     const body=await ctx.readJson(req),ids=body?.ids;
     if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>typeof id!=='string')||new Set(ids).size!==ids.length||!['confirm','leave-approve','leave-reject','checkin','checkin-review'].includes(body.action))return ctx.json(res,400,{ok:false,message:'请选择同一活动的有效报名，单次最多100条'});
     const leaveDecision=['leave-approve','leave-reject'].includes(body.action);
     if(leaveDecision&&(typeof body.reason!=='string'||body.reason.length>500))return ctx.json(res,400,{ok:false,message:'请假处理说明不能超过500字'});
     if(body.action==='confirm'&&w.confirmRegistrations){
       const results=await w.confirmRegistrations(ids);
       const confirmed=results.filter(item=>item.ok);
       const mailPending=notifyDecisions(ctx,confirmed.map(({id})=>({kind:'confirm',id})));
       for(const {id} of confirmed)await ctx.audit(req,session,'workflow.registrations.confirm',id);
       return ctx.json(res,200,{ok:true,results,...(mailPending?{mailPending:true}:{})});
     }
     const data=await w.overview(),rows=ids.map(id=>data.registrations.find(r=>r._id===id));
     const scopes=rows.map(r=>{const event=data.events.find(e=>e['活动ID']===r?.['活动ID']);return event?activityProjectKey(event):null;});
     if(rows.some(r=>!r)||scopes.some(scope=>!scope)||new Set(scopes).size!==1)return ctx.json(res,400,{ok:false,message:'批量操作必须属于同一活动项目'});
     const results=[],actor=ctx.actor(session);
     for(const id of ids){try{const result=body.action==='confirm'?await w.confirm(id):leaveDecision?await w.decideLeave(id,body.action==='leave-approve',body.reason,actor,session.role==='super_admin'):body.action==='checkin'?await w.checkin(id,actor,'管理员批量核验现场到场'):await w.checkinAndReview(id,actor,body);await ctx.audit(req,session,`workflow.registrations.${body.action}`,id);results.push({id,ok:true,result:result||null});}catch(error){if(!error.statusCode)throw error;results.push({id,ok:false,message:error.message});}}
     const mailPending=(body.action==='confirm'||leaveDecision)&&notifyDecisions(ctx,results.filter(item=>item.ok).map(item=>({kind:leaveDecision?'leave':'confirm',id:item.id,...(leaveDecision?item.result?.notificationDecision:{})})));
     return ctx.json(res,200,{ok:true,results,...(mailPending?{mailPending:true}:{})});
   }
   const download=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/export.xlsx$/);
   if(download&&['GET','HEAD'].includes(req.method)){const id=decodeURIComponent(download[1]);await assertHoursMonth(id,url.searchParams.get('month'));await requireHoursReviewer(id);const draft=await w.exportDraft(id,url.searchParams.get('month'));if(req.method==='HEAD'){res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Cache-Control':'no-store'});return res.end();}await ctx.audit(req,session,'workflow.hours.export',id);return sendHoursWorkbook(res,draft,`${draft.eventName}-志愿时长录入表.xlsx`);}
   const exportMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/export-preview$/);
   if(req.method==='GET'&&exportMatch){const id=decodeURIComponent(exportMatch[1]);await assertHoursMonth(id,url.searchParams.get('month'));return ctx.json(res,200,{ok:true,...await w.exportDraft(id,url.searchParams.get('month'))});}
   const photoMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/registrations\/([^/]+)\/photo$/);
   if(photoMatch&&req.method==='GET'){const data=await w.read();const row=data.registrations.find(r=>r._id===decodeURIComponent(photoMatch[1]));if(!row)return ctx.json(res,404,{ok:false,message:'报名不存在'});return sendPhoto(res,row['签到照片ID']);}
   const actor=ctx.actor(session);
   const sourceRegistration=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/source-registration$/);
   if(sourceRegistration&&req.method==='POST'){
     const body=await ctx.readJson(req),id=decodeURIComponent(sourceRegistration[1]);
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['enabled','revision','scope','ids'].includes(key)))return ctx.json(res,400,{ok:false,message:'报名开关字段无效'});
     const selection=body.scope==='selection';
     // Only a selection batch carries explicit session ids; other scopes keep the existing contract.
     if(Boolean(body.ids)!==selection)return ctx.json(res,400,{ok:false,message:'批量场次选择与作用范围不一致'});
     if(selection&&(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>500||body.ids.some(key=>typeof key!=='string'||!key)))return ctx.json(res,400,{ok:false,message:'批量场次选择无效'});
     const request={enabled:body.enabled,revision:body.revision,scope:body.scope,actor};
     if(selection)request.ids=body.ids;
     const result=await w.setSourceRegistration(id,request);
     await ctx.audit(req,session,'workflow.events.source-registration',id,{enabled:result.enabled,revision:result.revision,scope:result.scope,count:result.count});
     return ctx.json(res,200,{ok:true,result});
   }
   const reopenRegistration=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/reopen-registration$/);
   if(reopenRegistration&&req.method==='POST'){
     const body=await ctx.readJson(req),id=decodeURIComponent(reopenRegistration[1]);
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='reason'))return ctx.json(res,400,{ok:false,message:'回退字段无效'});
     const result=await w.reopenRegistration(id,{actor,reason:body.reason});
     await ctx.audit(req,session,'workflow.events.reopen-registration',id,{reason:result.reason});return ctx.json(res,200,{ok:true,result});
   }
   const schedule=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/schedule$/);
   if(schedule&&req.method==='POST'){
     const body=await ctx.readJson(req),id=decodeURIComponent(schedule[1]);
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='publishAt')||!Object.hasOwn(body,'publishAt')||body.publishAt!==null&&typeof body.publishAt!=='string')return ctx.json(res,400,{ok:false,message:'请选择有效的定时发布时间'});
     const result=await w.schedulePublication(id,body.publishAt,actor);
     await ctx.audit(req,session,'workflow.events.schedule',id);return ctx.json(res,200,{ok:true,result:result||null});
   }
   const workspaceContent=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/(workspace-content|workspace-preview|workspace-resubmit)$/);
   if(workspaceContent){
     if(!ctx.getWorkspaceBridge)return ctx.json(res,503,{ok:false,message:'新版活动编辑尚未开放'});
     const bridge=await ctx.getWorkspaceBridge(session,authority),id=decodeURIComponent(workspaceContent[1]),action=workspaceContent[2];
     if(req.method==='GET'&&action==='workspace-content')return ctx.json(res,200,{ok:true,result:await bridge.content(id,actor,authority?.events)});
     const body=await ctx.readJson(req),keys=action==='workspace-content'?['content','expectedVersion','token']:['token'];
     if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!keys.includes(key))||keys.some(key=>body[key]===undefined))return ctx.json(res,400,{ok:false,message:'活动编辑字段无效'});
     let result;
     if(req.method==='PATCH'&&action==='workspace-content')result=await bridge.save(id,body,actor);
     else if(req.method==='POST'&&action==='workspace-preview')result=await w.confirmWorkspacePreview(id,body,actor);
     else if(req.method==='POST'&&action==='workspace-resubmit')result=await w.resubmitWorkspace(id,body,actor);
     else return ctx.json(res,405,{ok:false,message:'操作不支持'});
     if(action==='workspace-resubmit')ctx.queueApprovalReminders?.();await ctx.audit(req,session,`workflow.events.${action}`,id);return ctx.json(res,200,{ok:true,result});
   }
   const configurePositions=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/configure-positions$/);
   if(configurePositions&&req.method==='POST'){
     const id=decodeURIComponent(configurePositions[1]),result=await w.configurePositions(id,await ctx.readJson(req),actor);
     await ctx.audit(req,session,'workflow.events.configure-positions',id);return ctx.json(res,200,{ok:true,result});
   }
   const returnApproval=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/return-approval$/);
   if(returnApproval&&req.method==='POST'){
     const id=decodeURIComponent(returnApproval[1]),body=await ctx.readJson(req);
     await w.returnApproval(id,actor,session.role,body.reason,body.token);
     await ctx.audit(req,session,'workflow.events.return-approval',id,{reason:body.reason});return ctx.json(res,200,{ok:true});
   }
   const settings=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/registration-settings$/);
   if(settings&&req.method==='PATCH'){const result=await w.ordinarySettings(decodeURIComponent(settings[1]),await ctx.readJson(req),actor);await ctx.audit(req,session,'workflow.group.registration-settings',result.groupId);return ctx.json(res,200,{ok:true,result});}
   if(req.method==='GET'&&url.pathname==='/api/volunteer/workflow/sources'){let managed=[];const warnings=[];if(ctx.getManagedSources)try{managed=await ctx.getManagedSources();}catch{warnings.push('活动项目表暂时无法读取；志愿服务表中的活动仍可配置。');}return ctx.json(res,200,{ok:true,sources:await w.sources(managed),warnings});}
   if(req.method==='POST'&&url.pathname==='/api/volunteer/workflow/adopt'){const body=await ctx.readJson(req);const managed=body.key?.startsWith('managed:')&&ctx.getManagedSources?await ctx.getManagedSources():[];const row=await w.adopt(body.key,await validateOwners(body.config),actor,managed);await ctx.audit(req,session,'workflow.source.adopt',row._id);return ctx.json(res,201,{ok:true,result:row});}
   const noticeMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/notice$/);
   if(req.method==='PATCH'&&noticeMatch){const body=await ctx.readJson(req);await w.editNotice(decodeURIComponent(noticeMatch[1]),body.text,actor,{publishAt:body.publishAt});await ctx.audit(req,session,'workflow.events.notice',decodeURIComponent(noticeMatch[1]));return ctx.json(res,200,{ok:true});}
   const editMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)$/);
   if(req.method==='PATCH'&&editMatch){await w.edit(decodeURIComponent(editMatch[1]),await validateOwners(await ctx.readJson(req)),actor);await ctx.audit(req,session,'workflow.events.edit',decodeURIComponent(editMatch[1]));return ctx.json(res,200,{ok:true});}

   if(req.method==='POST'&&url.pathname==='/api/volunteer/workflow/blood-roster'){const result=await w.prepareBloodWeek(await ctx.readJson(req),actor);await ctx.audit(req,session,'workflow.blood.prepare',String(result.count));return ctx.json(res,201,{ok:true,result});}
   if(req.method==='POST'&&url.pathname==='/api/volunteer/workflow/events'){const row=await w.create(await validateOwners(await ctx.readJson(req)),actor);if(row['状态']==='待审核')ctx.queueApprovalReminders?.();return ctx.json(res,201,{ok:true,result:row});}
  const match=url.pathname.match(/^\/api\/volunteer\/workflow\/(events|registrations|hours)\/([^/]+)\/(approve|publish|confirm|checkin-review|checkin-ticket|checkin|review|post|stop|resume-stop|submit|archive|restore|close|finish|reject|revoke-confirmation|leave-approve|leave-reject)$/);
  if(match&&req.method==='POST'){const [,kind,encoded,action]=match,id=decodeURIComponent(encoded);const body=await ctx.readJson(req);let result,decision=null;
    if(kind==='registrations'&&action==='checkin-ticket'){result=await w.issueCheckinTicket(id,actor);await ctx.audit(req,session,'workflow.registrations.checkin-ticket',id);return ctx.json(res,200,{ok:true,result});}
     if(kind==='events'&&action==='approve')result=await w.approve(id,actor,session.role,body.token);
     else if(kind==='events'&&action==='finish'){
       const sheet=await requireHoursReviewer(id,{submitted:true});
       if(sheet.pending.length||sheet.ledger.some(row=>!isWorkspaceHoursRow(row)&&!['已批准','已入账'].includes(row['状态'])))return ctx.json(res,409,{ok:false,message:'请完成整份时长表审核后再结束活动'});
       result=await w.finish(id,actor);
     }
     else if(kind==='events'&&action==='close'){
       if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>key!=='scope')||body.scope!==undefined&&!['event','project'].includes(body.scope))return ctx.json(res,400,{ok:false,message:'结束范围无效'});
       result=await w.close(id,{scope:body.scope,actor:ctx.actor(session)});
     }
     else if(kind==='events'&&['submit','archive','restore','finish'].includes(action))result=await w[action](id);
     else if(kind==='events'&&action==='stop'){
       if(body.ids!==undefined&&(!Array.isArray(body.ids)||body.ids.some(value=>typeof value!=='string')))return ctx.json(res,400,{ok:false,message:'停点范围无效'});
       result=await w.stop(id,body.reason,{ids:body.ids,actor:ctx.actor(session)});
       result={...result,notified:await notifyStopRegistrants(ctx,w,id,body.reason,result.ids,result.at)};
     }
     else if(kind==='events'&&action==='resume-stop'){
       if(body.ids!==undefined&&(!Array.isArray(body.ids)||body.ids.some(value=>typeof value!=='string')))return ctx.json(res,400,{ok:false,message:'恢复范围无效'});
       result=await w.resumeStop(id,{ids:body.ids,actor:ctx.actor(session)});
     }
     else if(kind==='events'&&action==='publish')result=await w.publish(id,{publishAt:null,actor});
     else if(kind==='registrations'&&['confirm','reject','revoke-confirmation'].includes(action)){
       if(body.reopen!==undefined&&(typeof body.reopen!=='boolean'||action!=='reject'))return ctx.json(res,400,{ok:false,message:'名额开放选项无效'});
       const data=await w.read(),row=data.registrations.find(r=>r._id===id),event=data.events.find(e=>e['活动ID']===row?.['活动ID']);
       if(!event)return ctx.json(res,404,{ok:false,message:'报名不存在'});if(registryType(event))return ctx.json(res,409,{ok:false,message:'请从登记总表核验此记录'});
       if(!scheduledSession(event)&&(body.token||rosterReview(event)||JSON.parse(event['报名页配置']||'{}').approval?.mode==='workspace-regional')){
         result=await w.stageRoster(event._id,[id],action==='confirm'?'confirm':action==='reject'?'reject':'reset',body.reason,body.token,{immediate:action!=='revoke-confirmation',actor});
         if((action!=='revoke-confirmation'||result.immediate)&&ctx.queueRegistrationNotifications){result.mailPending=true;try{ctx.queueRegistrationNotifications();}catch{/* The committed result remains eligible for background recovery. */}}
         else if(action!=='revoke-confirmation'||result.immediate)try{
           result.mail=await w.deliverRoster(event._id,{send:ctx.sendResultMail||(()=>Promise.resolve({ok:false})),statuses:ctx.getResultMailStatus});
           if(result.mail.remaining||result.mail.failedCount||result.mail.unknown?.length)result.mailPending=true;
         }catch{result.mailPending=true;}
       }
       else if(action==='revoke-confirmation')return ctx.json(res,409,{ok:false,message:'请从名单确认工作台进行调整。'});
       else{result=action==='confirm'?await w.confirm(id):await w.reject(id,body.reason,{reopen:body.reopen!==false});decision=action;}
     }
     else if(kind==='registrations'&&['leave-approve','leave-reject'].includes(action)){result=await w.decideLeave(id,action==='leave-approve',body.reason,ctx.actor(session),session.role==='super_admin');decision='leave';}
     else if(kind==='registrations'&&action==='checkin-review')result=await w.checkinAndReview(id,actor,body);
     else if(kind==='registrations'&&action==='checkin'){if(!body.ticket)return ctx.json(res,400,{ok:false,message:'现场签到需要服务端签发的凭证'});result=await w.checkinByTicket(body.ticket,actor,body.note,id);}
     else if(kind==='registrations'&&action==='review')result=await w.reviewHours(id,actor,body);
     else if(kind==='hours'&&['approve','post'].includes(action)){
       const row=(await w.read()).ledger.find(row=>row._id===id);if(!row)return ctx.json(res,404,{ok:false,message:'时长不存在'});
       await requireHoursReviewer(row['活动ID'],{submitted:true});result=action==='approve'?await w.approveHours(id,actor,session.role):await w.post(id);
     }
     else return ctx.json(res,404,{ok:false,message:'操作不存在'});
     if(kind==='hours'&&action==='approve')ctx.queueHoursSync?.();
     await ctx.audit(req,session,`workflow.${kind}.${action}`,id);
     if(kind==='events'&&['submit','approve','return-approval'].includes(action))ctx.queueApprovalReminders?.();
     if(decision&&notifyDecisions(ctx,[{kind:decision,id,...(decision==='leave'?result?.notificationDecision:decision==='reject'?{reason:body.reason}:{})}]))result={...(result&&typeof result==='object'?result:{}),mailPending:true};
     return ctx.json(res,200,{ok:true,result:result||null});
   }
 }
 return ctx.json(res,404,{ok:false,message:'流程接口不存在'});
}
