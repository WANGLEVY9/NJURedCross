import {eventResponsibleIds} from '../../public/app/shared/activity-responsibility.js';
import {notificationPreflight} from './notification-preflight.js';
import {eventMailVariables} from '../mail/templates.js';
import {mailSubject} from '../mail/subject.js';
/** Private management extensions. Directory output is an explicit business profile whitelist. */
import { hasPermission, isAccountActive } from '../permissions.js';
import {rosterReview,rosterMailKey} from '../../public/app/shared/roster-review.js';

/**
 * Result-mail evidence for one or several sessions of a project.
 *
 * Query registrations for the requested sessions only, then look up exact mail
 * keys once. No overview, check-in, ledger or profile table is needed.
 */
export async function mailStatusForEvents(ctx,w,ids,authorityEvents){
  const data=await w.mailStatusData(ids,authorityEvents);
  const groups=[];
  for(const id of ids){
    const event=data.events.find(e=>e._id===id);
    if(!event)continue;
    const review=rosterReview(event);
    const rows=data.registrations.filter(r=>r['活动ID']===event['活动ID']&&(review?(review.phase==='final'||review.immediate)&&review.published[r._id]:['已确认','已签到','未入选'].includes(r['报名状态'])));
    groups.push({review,rows,key:r=>rosterMailKey(r,review?.published?.[r._id])});
  }
  let statuses={};
  try{if(ctx.getResultMailStatus)statuses=await ctx.getResultMailStatus(groups.flatMap(group=>group.rows.map(group.key)));}catch{/* Missing records are unknown, never proof of non-delivery. */}
  return {
    items:groups.flatMap(({review,rows,key})=>rows.map(r=>{const k=key(r),receipt=review?.deliveries?.[k],status=receipt?.status==='sent'?receipt:statuses[k]?.status==='sent'?statuses[k]:receipt||statuses[k];return {id:r._id,status:['sent','failed','not_sent'].includes(status?.status)?status.status:'unknown',sentAt:status?.status==='sent'?status.sentAt||'':''};})),
    missing:ids.filter(id=>!data.events.some(e=>e._id===id)),
  };
}
export async function managementRoutes(req,res,url,ctx,w,session,authorityEvents) {
  const root='/api/volunteer/workflow';
  const attendanceReminder=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/attendance-reminder$/);
  if(attendanceReminder&&req.method==='POST'){
    const id=decodeURIComponent(attendanceReminder[1]),body=await ctx.readJson(req);
    if(!body||Object.keys(body).some(key=>key!=='registrationId')||typeof body.registrationId!=='string'||!body.registrationId)return ctx.json(res,400,{ok:false,message:'请选择一条报名记录'});
    const data=await w.detail(id,authorityEvents),event=data.events.find(e=>e._id===id);
    if(!event||session.role!=='super_admin'&&!eventResponsibleIds(event).includes(ctx.actor(session)))return ctx.json(res,403,{ok:false,message:'仅活动负责人或超级管理员可以提醒签到'});
    const row=data.registrations.find(r=>r._id===body.registrationId&&r['活动ID']===event['活动ID']);
    if(!row)return ctx.json(res,404,{ok:false,message:'报名记录不存在'});
    const detail=await w.attendanceDetail(row._id,authorityEvents);
    if(row['报名状态']==='已签到'||row['签到照片ID']||row['签到行ID']||detail.hasPhoto||detail.verified||detail.legacy?.length)return ctx.json(res,200,{ok:true,status:'checked_in',message:'该同学已签到'});
    if(row['报名状态']!=='已确认'||['已批准','待审批'].includes(row['请假状态']))return ctx.json(res,409,{ok:false,message:'当前报名或请假状态不能发送签到提醒'});
    if(detail.warnings?.some(text=>/读取失败|关联缺失|不一致|相同场次报名/.test(text)))return ctx.json(res,409,{ok:false,message:'签到记录暂时无法确认，请核对后再提醒'});
    if(!ctx.getDirectory||!ctx.sendResultMail)return ctx.json(res,503,{ok:false,message:'邮件提醒服务暂不可用'});
    const recipient=notificationPreflight([event],[row],await ctx.getDirectory())[0];
    if(recipient.reason)return ctx.json(res,409,{ok:false,message:recipient.reason});
    // One durable delivery key per participant/session/day also protects retries after a timeout.
    const message={to:recipient.email,subject:mailSubject('活动签到',`${event['活动名称']}签到提醒`),text:`${row['姓名']}同学：\n你报名的以下志愿服务尚未提交签到，请及时登录平台完成签到并上传所需凭证。\n\n${recipient.information}\n\n请进入“我的报名”查看对应场次并完成签到：\nhttps://njuredcross.cn/me\n如已提交或遇到问题，请联系活动负责人核对。`,templateId:'attendance-reminder',templateVariables:{...eventMailVariables(event,row),'报名网址':'https://njuredcross.cn/me'},kind:'workflow-result',idempotencyKey:`WF-ATTENDANCE-REMINDER:${row._id}:${new Date().toISOString().slice(0,10)}`};
    let sent;try{sent=await ctx.sendResultMail(message);}catch{return ctx.json(res,503,{ok:false,message:'未收到明确发送回执，邮件可能已发出，请先核对'});}
    if(!sent?.ok||!['smtp','idempotent-skip'].includes(sent.transport))return ctx.json(res,503,{ok:false,message:sent?.retryable===true?'邮件暂未发送成功，请稍后重试':'未收到明确发送回执，邮件可能已发出，请先核对'});
    await ctx.audit(req,session,'workflow.attendance.remind',row._id);
    return ctx.json(res,200,{ok:true,status:'sent',message:'签到提醒邮件已发送'});
  }
  const mailEdit=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/success-mail$/);
  if(mailEdit&&req.method==='PATCH'){
    const body=await ctx.readJson(req),id=decodeURIComponent(mailEdit[1]);
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(key=>!['template','token'].includes(key)))return ctx.json(res,400,{ok:false,message:'邮件编辑字段无效'});
    await w.saveSuccessMail(id,body.template,body.token);
    await ctx.audit(req,session,'workflow.success-mail.save',id);
    return ctx.json(res,200,{ok:true});
  }
  const statusMatch=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/mail-status$/);
  if(statusMatch&&req.method==='GET'){
    const {items,missing}=await mailStatusForEvents(ctx,w,[decodeURIComponent(statusMatch[1])],authorityEvents);
    if(missing.length)return ctx.json(res,404,{ok:false,message:'活动不存在'});
    return ctx.json(res,200,{ok:true,items});
  }
  // 批量端点在 workflow-api.js 中注册：那里才有逐活动的权限断言。
  if(url.pathname===`${root}/directory`&&req.method==='GET') {
    const accounts=ctx.getDirectory?await ctx.getDirectory():[];
    const eventId=url.searchParams.get('event');
    const data=eventId?await w.detail(eventId,authorityEvents):url.searchParams.get('owners')==='true'?{registrations:[]}:await w.overview();const ids=new Set(data.registrations.map(r=>r['账号ID']));
    let participants=accounts;let profileWarning=false;
    if(ctx.getParticipantDirectory)try{participants=await ctx.getParticipantDirectory(accounts,data.registrations);}catch{profileWarning=true;}
    return ctx.json(res,200,{ok:true,administrators:accounts.filter(a=>isAccountActive(a)&&(ctx.getEventAuthority?a.organization?.verified:hasPermission(a,'events'))).map(a=>({id:a.accountId||a.username,name:a.realName||a.label||a.username,studentId:a.studentId||''})),
      profileWarning,participants:participants.filter(a=>ids.has(a.accountId)).map(a=>({accountId:a.accountId,realName:a.realName,studentId:a.studentId,campus:a.campus||'',department:a.department||'',organizationDepartment:a.organizationDepartment||a.division||'',grade:a.grade||'',phone:a.phone||'',email:a.email||'',gender:a.gender||'',wechat:a.wechat||'',qq:a.qq||'',certificateStatus:['yes','no'].includes(a.certificateStatus)?a.certificateStatus:'unknown',certificate:a.certificate||'',coreMemberStatus:['yes','no'].includes(a.coreMemberStatus)?a.coreMemberStatus:'unknown'}))});
  }
  const match=url.pathname.match(/^\/api\/volunteer\/workflow\/events\/([^/]+)\/(batch-decide|finalize-roster|reopen-roster|notify-results)$/);
  if(!match||req.method!=='POST')return false;
  const id=decodeURIComponent(match[1]),body=await ctx.readJson(req);
  if(match[2]==='batch-decide'){
    if(!body||typeof body!=='object'||Array.isArray(body)||body.immediate!==undefined&&typeof body.immediate!=='boolean')return ctx.json(res,400,{ok:false,message:'名单审批字段无效'});
    // Both outcomes publish immediately; explicit draft edits remain compatible.
    // Explicit immediate:false remains available for a deliberate draft edit.
    const immediate=['confirm','reject'].includes(body.decision)&&body.immediate!==false;
    const result=await w.stageRoster(id,body.ids,body.decision,body.reason,body.token,{immediate,actor:ctx.actor(session)});
    if(immediate||result.immediate){
      try{
        if(ctx.queueRegistrationNotifications){
          result.mailPending=true;
          ctx.queueRegistrationNotifications();
        }else{
          result.mail=await w.deliverRoster(id,{send:ctx.sendResultMail||(()=>Promise.resolve({ok:false})),statuses:ctx.getResultMailStatus});
          if(result.mail.remaining||result.mail.failedCount||result.mail.unknown?.length)result.mailPending=true;
        }
      }
      catch{result.mailPending=true;}
    }
    await ctx.audit(req,session,'workflow.registrations.batch',id);
    return ctx.json(res,200,{ok:true,result});
  }
  if(match[2]==='reopen-roster'){
    await w.reopenRoster(id,body.token);await ctx.audit(req,session,'workflow.roster.reopen',id);return ctx.json(res,200,{ok:true});
  }
  if(match[2]==='finalize-roster'){
    await w.finalizeRoster(id,body.token,ctx.actor(session),{resumeOnly:true});await ctx.audit(req,session,'workflow.roster.finalize',id);
  }
  if(match[2]==='notify-results'&&(body.preview===true||body.repeat===true)){
    if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>10||new Set(body.ids).size!==body.ids.length||body.ids.some(value=>typeof value!=='string'))return ctx.json(res,400,{ok:false,message:'每批请选择1至10条报名记录'});
    const data=await w.detail(id),event=data.events.find(e=>e._id===id);
    if(!event||session.role!=='super_admin'&&!eventResponsibleIds(event).includes(ctx.actor(session)))return ctx.json(res,403,{ok:false,message:'仅活动负责人或超级管理员可以再次通知'});
    const rows=data.registrations.filter(row=>body.ids.includes(row._id)&&row['活动ID']===event?.['活动ID']&&['已确认','已签到','未入选'].includes(row['报名状态'])&&row['请假状态']!=='待审批');
    if(rows.length!==body.ids.length)return ctx.json(res,409,{ok:false,message:'报名状态已变化，请刷新名单'});
    if(!ctx.getDirectory)return ctx.json(res,503,{ok:false,message:'邮箱核验服务暂不可用'});
    const items=notificationPreflight(data.events,rows,await ctx.getDirectory());
    if(body.preview===true)return ctx.json(res,200,{ok:true,items});
    if(items.some(item=>item.reason))return ctx.json(res,409,{ok:false,message:'存在未通过邮箱核验的报名，请先查看详情',items});
    if(typeof body.requestId!=='string'||!/^[-a-zA-Z0-9]{16,80}$/.test(body.requestId))return ctx.json(res,400,{ok:false,message:'通知批次无效'});
    const results=[];
    for(const row of rows){const recipient=items.find(item=>item.id===row._id),success=row['报名状态']!=='未入选';let sent;
      try{sent=await ctx.sendResultMail({to:recipient.email,subject:mailSubject('活动报名',`${event['活动名称']}报名结果`),text:`${row['姓名']}同学：\n${recipient.information}\n报名结果：${success?'报名成功':'报名失败'}\n${row['处理说明']||''}`,templateId:success?'registration-success':'registration-result',templateVariables:eventMailVariables(event,row),kind:'workflow-result',idempotencyKey:`WF-RENOTICE:${body.requestId}:${row['报名ID']||row._id}`});}catch{sent={ok:false,retryable:false};}
      results.push({id:row._id,status:sent?.ok&&sent.transport!=='console'?'sent':sent?.retryable===true?'failed':'unknown',reason:sent?.ok?'':sent?.retryable===true?'邮件服务未完成发送，可稍后重试':'未收到明确发送回执，邮件可能已发出，请先核对'});
    }
    await ctx.audit(req,session,'workflow.registrations.renotify',id);return ctx.json(res,200,{ok:true,results});
  }
  const result=await w.deliverRoster(id,{send:ctx.sendResultMail||(()=>Promise.resolve({ok:false})),statuses:ctx.getResultMailStatus,retry:body.retry===true});
  await ctx.audit(req,session,'workflow.registrations.notify',id);
  return ctx.json(res,200,{ok:true,result});
}
