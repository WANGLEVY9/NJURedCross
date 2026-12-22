import {createHash,createHmac} from 'node:crypto';
import {projectEvents} from '../../public/app/shared/activity-projects.js';
import {positionOptionLabel,runningHourDefaults} from '../../public/app/shared/activity-running.js';
import {workflowConfig} from './blood-roster.js';
import {matchRunningImport} from './running-import.js';
import {runningTemplateWorkbook} from './running-template.js';
import {readHoursConfig,encodeHoursConfig} from './hours-config-state.js';
import {isManualHoursRegistration} from './manual-hours.js';
const fail=(statusCode,message)=>Object.assign(new Error(message),{statusCode,code:'running_review_conflict'});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const keys=['serviceHours','trainingHours','travelHours'];

/**
 * 初审明细存在「网站服务时长明细表」（WF.ledger）的独立行上，用幂等键前缀与旧的
 * 时长流程隔离；活动的「报名页配置」只保留流程状态。
 *
 * 原先明细整包塞进「报名页配置」，而该文本列上限 10000 字符：一条初审记录约 231
 * 字符，四十余条就会撞顶，NJUTable 静默截断后整行配置永久不可读。献血周按周一归
 * 周，16 个场次合计三百余条参与记录，从一开始就不可能存下。明细改为一人一行后
 * 不再受单字段容量限制，且汇总只认「已批准／已入账」，不会污染志愿时长。
 */
export const RUNNING_LEDGER_PREFIX='RUNNING:';
export const FINAL_LEDGER_PREFIX='FINAL:';
export const runningLedgerKey=registrationId=>`${RUNNING_LEDGER_PREFIX}${registrationId}`;
export const finalLedgerKey=registrationId=>`${FINAL_LEDGER_PREFIX}${registrationId}`;
const WORKSPACE_PREFIXES=[RUNNING_LEDGER_PREFIX,FINAL_LEDGER_PREFIX];
/** 新版时长链路（初审 + 终审）写入的台账行，旧流程的导出/审批/退回都必须绕开。 */
export const isWorkspaceHoursRow=row=>WORKSPACE_PREFIXES.some(prefix=>String(row?.['幂等键']||'').startsWith(prefix));
export const isRunningLedgerRow=row=>String(row?.['幂等键']||'').startsWith(RUNNING_LEDGER_PREFIX);
export const isFinalLedgerRow=row=>String(row?.['幂等键']||'').startsWith(FINAL_LEDGER_PREFIX);
const META_VERSION=2;
/** 判定类信息没有专属列，压缩成 JSON 写进「备注」；时长本身走数值列。 */
const encodeMeta=item=>JSON.stringify({v:META_VERSION,d:item.decision||'',e:item.evidenceChecked===true,...(item.attendanceUrl?{u:item.attendanceUrl}:{})});
function decodeMeta(raw){
 const text=String(raw||'');
 if(text.startsWith('{')){
  try{
   const meta=JSON.parse(text);
   if(meta&&meta.v===META_VERSION)return {decision:['pass','fail'].includes(meta.d)?meta.d:'',evidenceChecked:meta.e===true,...(meta.u?{attendanceUrl:meta.u}:{})};
  }catch{/* 落到旧格式 */ }
  return {decision:'',evidenceChecked:false};
 }
 // 早期草稿用管道分隔，读取时继续兼容。
 const [version,decision,evidence,...rest]=text.split('|');
 if(version!=='v1')return {decision:'',evidenceChecked:false};
 const url=rest.join('|');
 return {decision:['pass','fail'].includes(decision)?decision:'',evidenceChecked:evidence==='1',...(url?{attendanceUrl:url}:{})};
}
const toNumber=value=>Number.isFinite(Number(value))?Number(value):0;
/** 固定字段顺序后再比较，避免「配置内旧数据」与「台账还原数据」因键序不同被判成不同。 */
const canonical=item=>JSON.stringify([item.id,toNumber(item.serviceHours),toNumber(item.trainingHours),toNumber(item.travelHours),item.decision||'',item.reason||'',item.evidenceChecked===true,item.attendanceUrl||'']);
/** 从台账行还原初审明细；jobIds 用于限定到本项目。 */
export function runningLedgerEntries(data,jobIds){
 const ids=jobIds instanceof Set?jobIds:new Set(jobIds||[]);
 return (data?.ledger||[]).filter(row=>isRunningLedgerRow(row)&&(!ids.size||ids.has(row['活动ID']))).map(row=>({
  id:row['报名行ID'],serviceHours:toNumber(row['服务时长']),trainingHours:toNumber(row['培训时长']),travelHours:toNumber(row['交通时长']),
  ...decodeMeta(row['备注']),reason:row['退回原因']||'',sourceDigest:row['来源摘要']||'',
 }));
}
/** 单条判断：某报名行是否已有初审记录（请假策略等处使用）。 */
export function hasRunningEntry(data,registrationId){return (data?.ledger||[]).some(row=>isRunningLedgerRow(row)&&row['报名行ID']===registrationId);}
/**
 * 终审明细行：与初审分开存（`FINAL:` 前缀），保证初审判定与来源摘要冻结不被终审覆盖。
 * 备注列存 JSON，含终审结论、证据核验、初审结论、备注与补录信息。
 */
export function finalLedgerEntries(data,jobIds){
 const ids=jobIds instanceof Set?jobIds:new Set(jobIds||[]);
 return (data?.ledger||[]).filter(row=>isFinalLedgerRow(row)&&(!ids.size||ids.has(row['活动ID']))).map(row=>{
  let meta={};
  try{const parsed=JSON.parse(String(row['备注']||''));if(parsed&&parsed.v===META_VERSION)meta=parsed;}catch{/* 保底按空处理 */}
  return {id:row['报名行ID'],studentId:row['学号']||'',location:row['具体工作地点']||'',dates:row['正式工作日期']||'',work:row['工作内容']||'',
   remark:meta.r||'',serviceHours:toNumber(row['服务时长']),trainingHours:toNumber(row['培训时长']),travelHours:toNumber(row['交通时长']),
   decision:['pass','fail'].includes(meta.d)?meta.d:'',reason:row['退回原因']||'',evidenceChecked:meta.e===true,firstDecision:meta.f||'',
   // 补录确认状态：历史补录行没有该字段，一律按已确认处理——升级不能让在途项目卡在导出。
   ...(meta.m?{manual:true,requestId:meta.m.requestId,fingerprint:meta.m.fingerprint,addedBy:meta.m.addedBy,
    // 终审保存和导出会重新编码备注，保留原补录的确认依据。
    ...(meta.m.approvedBy?{approvedBy:meta.m.approvedBy}:{}),...(meta.m.approvedAt?{approvedAt:meta.m.approvedAt}:{}),
    ...(meta.m.self===true?{selfReview:true}:{}),
    manualApproval:['pending','approved','revoked'].includes(meta.m.approval)?meta.m.approval:'approved'}:{}),status:row['状态']||'',sourceDigest:row['来源摘要']||''};
 });
}
/**
 * 补录行的对外视图。
 *
 * 「进行中」页的补录区和终审页的补录清单必须看到同一份字段：岗位与三项时长。
 * 两处曾各写一份，其中一处漏掉 serviceHours/trainingHours/travelHours，
 * 界面就只剩「服务 undefined · 培训 undefined · 交通 undefined」。合并成一个函数，
 * 字段增减只改这里。
 *
 * `position` 以报名行自己的「岗位」为准：补录写入时记的就是所选岗位，比按活动ID
 * 回查岗位行更直接，也不会因同项目多岗位共用地点而指错。
 */
export function supplementRowsOf(finalRows,registrations,jobs,actor){
 const byId=new Map([...(registrations||[])].map(row=>[row._id,row]));
 const jobOf=new Map([...(jobs||[])].map(row=>[row['活动ID'],row]));
 return [...(finalRows?.values()||[])].filter(row=>row.manual).map(row=>{
  const reg=byId.get(row.id)||{},job=jobOf.get(reg['活动ID'])||{},approval=row.manualApproval||'approved';
  const position=reg['岗位']||job['岗位']||job['活动名称']||'';
  const positionLabel=positionOptionLabel({岗位:position,地点:job['地点'],
   报名日期:reg['报名日期']||job['报名日期'],报名时段:reg['报名时段']||job['报名时段']});
  return {id:row.id,name:reg['姓名']||'',studentId:row.studentId||reg['学号']||'',department:reg['院系']||'',
   position,positionLabel,approval,addedBy:row.addedBy||'',
   serviceHours:row.serviceHours,trainingHours:row.trainingHours,travelHours:row.travelHours,
   // 只有补录人本人、且仍待确认时才允许撤回。
   canRevoke:approval==='pending'&&row.addedBy===actor,
   revoked:reg['报名状态']==='已撤回'||approval==='revoked'};
 }).filter(row=>!row.revoked);
}
/**
 * 「参与与签到依据」摘要有三版口径：
 * - v3（`v3:` 前缀，当前口径）：与 v2 同字段，但 events 只取承载报名的班次。项目容器
 *   （`bookingMode==='grouped'` 的父活动）自己没有任何报名行，改它的介绍、公告并重新
 *   审批，与「谁参与、有没有签到」无关，却会把整份摘要换掉——生产已因此把一个已完成
 *   初审的项目挡在终审门外（2026-11-27 11.27 防艾展台）。
 * - v2（`v2:` 前缀）：业务字段取 sha256 且先按身份排序，但 events 含项目容器。
 * - v1（无前缀的裸 hex）：把整行对象塞进 JSON。`修改时间`、`修改者`、链接列这些
 *   与依据无关的列也会改摘要，行序一变摘要也变。表服务换一种顺序返回、自动化补写
 *   一次无关列，终审就报「参与或签到依据已改变」——生产已发生，且改的不是依据。
 * 存量在途项目仍按各自前缀重算，不会因为发版集体 409；重新提交时自动写成 v3。
 * 逐人台账行里的 `来源摘要` 仍按 v2 写：那是「这一条报名」的证据指纹，与整体口径无关，
 * 换算法会让已落库的逐人摘要全部对不上，反而把初审结论清空。
 */
export const SOURCE_DIGEST_VERSION='v2:';
export const SOURCE_DIGEST_VERSION_V3='v3:';
export const isV2SourceDigest=value=>String(value||'').startsWith(SOURCE_DIGEST_VERSION);
export const isV3SourceDigest=value=>String(value||'').startsWith(SOURCE_DIGEST_VERSION_V3);
const versionedHash=value=>SOURCE_DIGEST_VERSION+hash(value);
// 排序只为确定性：不依赖 locale/ICU，同一份数据在任何机器上都要算出同一个摘要。
const compareText=(a,b)=>{const x=String(a??''),y=String(b??'');return x<y?-1:x>y?1:0};
const byFirstThenAll=(a,b)=>compareText(a[0],b[0])||compareText(JSON.stringify(a),JSON.stringify(b));
const digestRows=fields=>rows=>rows.map(fields).sort(byFirstThenAll);
/** 报名行：只取决定「谁参与、哪一场、是否请假、有没有签到证据」的列。姓名/院系/
 * 邮箱是展示字段，`处理说明` 是审核结论——它们变了不该推翻已经做完的时长初审。 */
const registrationSourceFields=row=>[row._id,row['活动ID'],row['学号'],row['账号ID'],row['报名状态'],row['请假状态'],row['签到照片ID'],row['签到行ID'],row['报名日期'],row['报名时段']];
/** 签到行只认绑定与身份：`核验说明`、`活动时间` 是备注，改了不该推翻初审结论。 */
const checkinSourceFields=row=>[row._id,row['报名行ID'],row['活动ID'],row['账号ID'],row['学号']];
/** 旧时长台账行：值与状态影响汇总，修订人/修订时间不影响。 */
const ledgerSourceFields=row=>[row._id,row['幂等键'],row['报名行ID'],row['活动ID'],row['学号'],row['账号ID'],row['服务时长'],row['培训时长'],row['交通时长'],row['状态']];
/** v1 原样保留：存量摘要必须能重算出同一个值，否则发布当天所有在途项目都进不去终审。 */
function runningSourceDigestV1(events,registrations,checkins,ledger){const ids=new Set(events.filter(row=>workflowConfig(row).bookingMode!=='grouped').map(row=>row['活动ID']));return hash([events.map(row=>[row._id,row['活动ID'],row['状态'],row['申请版本'],row['批准摘要']]),registrations,checkins.filter(row=>ids.has(row['活动ID'])),ledger.filter(row=>ids.has(row['活动ID'])&&!isWorkspaceHoursRow(row))]);}
/**
 * events 之外的三个块在两版口径里完全相同，抽出来避免「改一处忘一处」。
 * `containers` 为 true 时把项目容器也算进 events 块（v2 的历史行为，必须逐字复现）。
 */
function digestPayload(events,registrations,checkins,ledger,{containers}){
 const ids=new Set(events.filter(row=>workflowConfig(row).bookingMode!=='grouped').map(row=>row['活动ID']));
 // 补录行（`WMH-`）由终审的独立通道核验，不进这份摘要。两边必须一致：初审把补录
 // 算进来、终审又剔出去，提交时存下的值就永远比终审重算的多一条，必然 409。
 const manual=new Set(registrations.filter(isManualHoursRegistration).map(row=>row._id));
 const evidence=containers?events:events.filter(row=>workflowConfig(row).bookingMode!=='grouped');
 return [
  digestRows(row=>[row._id,row['活动ID'],row['状态'],row['申请版本'],row['批准摘要']])(evidence),
  digestRows(registrationSourceFields)(registrations.filter(row=>!manual.has(row._id))),
  digestRows(checkinSourceFields)(checkins.filter(row=>ids.has(row['活动ID'])&&!manual.has(row['报名行ID']))),
  digestRows(ledgerSourceFields)(ledger.filter(row=>ids.has(row['活动ID'])&&!isWorkspaceHoursRow(row)&&!manual.has(row['报名行ID'])))
 ];
}
/** v2：含项目容器。只为重算存量在途项目的冻结值而保留。 */
export function runningSourceDigest(events,registrations,checkins,ledger){
 return SOURCE_DIGEST_VERSION+hash(digestPayload(events,registrations,checkins,ledger,{containers:true}));
}
/** v3（当前口径）：events 只取承载报名的班次，项目容器不参与。 */
export function currentSourceDigest(events,registrations,checkins,ledger){
 return SOURCE_DIGEST_VERSION_V3+hash(digestPayload(events,registrations,checkins,ledger,{containers:false}));
}
/**
 * 单条报名行的来源摘要，与初审落库时写进台账 `来源摘要` 的口径一致。
 * 终审用它判断「整体摘要变了，到底是哪个人/哪次签到的证据变了」。
 */
export function registrationEvidenceDigest(job,registration,checkins,version=2){
 return version===1?hash([job?.['批准摘要'],registration,checkins])
  :versionedHash([job?.['批准摘要'],registration?registrationSourceFields(registration):null,digestRows(checkinSourceFields)(checkins)]);
}
/** 按「存量摘要自己的口径」重算，供终审等处比对；无前缀（含 undefined）一律视为 v1。 */
export function recomputeSourceDigest(stored,...args){
 if(isV3SourceDigest(stored))return currentSourceDigest(...args);
 return isV2SourceDigest(stored)?runningSourceDigest(...args):runningSourceDigestV1(...args);
}
export function normalizeRunningItem(item){
 if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).some(key=>!['id',...keys,'decision','reason','evidenceChecked','attendanceUrl'].includes(key))||typeof item.id!=='string'||!item.id)throw fail(400,'初审记录无效');
 const result={id:item.id};
 for(const key of keys){if(!['string','number'].includes(typeof item[key])||String(item[key]).trim()===''||!Number.isFinite(Number(item[key]))||Number(item[key])<0||Number(item[key])>100000)throw fail(400,'请填写有效的非负时长');result[key]=Number(item[key]);}
 if(!['','pass','fail'].includes(item.decision))throw fail(400,'请选择初审结果');
 result.decision=item.decision;result.reason=typeof item.reason==='string'?item.reason.trim():'';result.evidenceChecked=item.evidenceChecked===true;
 if(result.reason.length>500||result.decision==='fail'&&!result.reason)throw fail(400,'初审不通过需填写原因，最多500字');
 if(item.attendanceUrl!==undefined&&item.attendanceUrl!==''){
  if(typeof item.attendanceUrl!=='string'||item.attendanceUrl.length>2000)throw fail(400,'签到链接无效');
  let url;try{url=new URL(item.attendanceUrl);}catch{throw fail(400,'签到链接无效');}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw fail(400,'签到链接只支持网页地址');result.attendanceUrl=url.href;
 }
 return result;
}

/**
 * 负责人初审（独立于终审与入账）。
 *
 * 逐人明细写在「网站服务时长明细表」的独立行上（幂等键 `RUNNING:` 前缀），
 * 不创建签到、不写正式台账、不进已批准汇总；活动「报名页配置」只保留流程状态。
 */
export function createRunningReview({stateStore,read,write,update,append,appendRows,updateRows,WF,approved,authorize,secret,now=()=>Date.now()}){
 /** 单条报名行的来源摘要。整行入账（v1）的阈值比整体摘要更低：报名行只要被
  * 补写一次 `修改时间`，这条记录的初审结论就会被读成「来源已变」而清空。 */
 function recordDigestV1(ctx,id){const row=ctx.registrations.find(row=>row._id===id),event=ctx.jobs.find(event=>event['活动ID']===row?.['活动ID']);return registrationEvidenceDigest(event,row,ctx.data.checkins.filter(check=>check['报名行ID']===id),1);}
 function recordDigestV2(ctx,id){
  const row=ctx.registrations.find(row=>row._id===id),event=ctx.jobs.find(event=>event['活动ID']===row?.['活动ID']);
  return registrationEvidenceDigest(event,row,ctx.data.checkins.filter(check=>check['报名行ID']===id),2);
 }
 function recordDigest(ctx,id,version=ctx.digestVersion){return version===1?recordDigestV1(ctx,id):recordDigestV2(ctx,id);}
 function ledgerPatch(ctx,item,actor,status){
  const reg=ctx.registrations.find(row=>row._id===item.id),job=ctx.jobs.find(row=>row['活动ID']===reg?.['活动ID']);
  return {幂等键:runningLedgerKey(item.id),报名行ID:item.id,签到行ID:reg?.['签到行ID']||'',活动ID:reg?.['活动ID']||'',
   账号ID:reg?.['账号ID']||'',学号:reg?.['学号']||'',姓名:reg?.['姓名']||'',规则版本:String(ctx.event['申请版本']||''),
   服务时长:item.serviceHours,培训时长:item.trainingHours,交通时长:item.travelHours,状态:status,
   核对人:actor,批准人:'',批准时间:'',入账时间:'',退回原因:item.decision==='fail'?item.reason:'',
   工作内容:job?.['工作内容']||'',具体工作地点:job?.['地点']||'',正式工作日期:job?.['报名日期']||'',
   备注:encodeMeta(item),来源摘要:recordDigest(ctx,item.id),修订人:actor,修订时间:new Date(now()).toISOString()};
 }
 async function context(id,actor,writing=false,authorityEvents){
  const data=await read(id,authorityEvents),event=data.events.find(row=>row._id===id),c=event?readHoursConfig(event,stateStore):{};
  if(!event)throw fail(404,'活动不存在');
  if(!c.workspaceSubmission||c.parentActivityId||c.approval?.mode!=='workspace-regional')throw fail(409,'请从新版项目活动进入时长初审');
  const events=projectEvents(data.events,event),jobs=events.filter(row=>workflowConfig(row).bookingMode!=='grouped');
  const state=c.finalHours?.status==='exported'?'已结束':'进行中';
  if(!events.length)throw fail(409,'项目内没有可审核的岗位');
  // 逐条列出不一致的班次：否则界面上只看到一句「项目状态已变化」，无法判断该去改哪一场。
  const misaligned=events.filter(row=>row['状态']!==state||!approved(row));
  if(misaligned.length){
   const detail=misaligned.map(row=>`${row['岗位']||row['活动名称']}（${row['状态']}${approved(row)?'':'·未批准'}）`).join('、');
   throw fail(409,`项目内班次状态不一致：${detail}；请在活动管理里打开该班次，用「活动信息修改」保存并完成审批（状态需为「${state}」）后重试`);
  }
  // 项目级授权：项目内任一目标通过即可。献血周这类 16 场次项目常由多人分担，
  // 若逐场次取交集，没有任何一个账号能提交整份初审——表现就是「待初审」却点不动。
  let canRecord=false,canRecordError=null;
  for(const target of events){
   try{await authorize(target,actor);canRecord=true;break;}
   catch(error){canRecordError=canRecordError||error;}
  }
  if(writing&&!canRecord){
   if(canRecordError)throw canRecordError;
   throw fail(403,'仅本项目负责人或超级管理员可以进行时长初审');
  }
  if(writing&&c.runningReview?.status==='submitted')throw fail(409,'时长已提交主席团审核');
  const ids=new Set(jobs.map(row=>row['活动ID']));
  const roster=data.registrations.filter(row=>ids.has(row['活动ID'])&&['已确认','已签到'].includes(row['报名状态'])&&row['请假状态']!=='已批准');
  // 补录行（`WMH-`）由终审的独立通道核验，不进初审名单：它没有 RUNNING 台账行，
  // 留在名单里只会按岗位预设时长出现在初审表、模板和上传结果里，把操作人填的补录
  // 时长顶掉；`entryCount` 也会比终审口径多一条，来源一漂移就 409。
  const registrations=roster.filter(row=>!isManualHoursRegistration(row));
  if(new Set(registrations.map(row=>row._id)).size!==registrations.length)throw fail(409,'参与记录重复，请核对');
  // Bind preview to every identity, outcome, attendance and existing ledger revision.
  // 摘要必须按完整名单重算：`digestPayload` 自己按 `WMH-` 过滤补录行与它们的签到，
  // 换成已过滤的名单会让补录签到行漏进摘要，终审重算时立刻判定「依据已改变」。
  const sourceDigest=currentSourceDigest(events,roster,data.checkins,data.ledger);
  // 存量项目的摘要可能是 v1（整行入摘要），只有按它自己的口径重算才比得上；
  // 没有历史摘要（首次提交）直接用 v3，存量项目一旦重新提交也会写成 v3。
  // 逐人台账行的 `来源摘要` 仍固定 v2，所以这里只认「v1 摘要」这一个例外。
  const storedDigest=String(c.runningReview?.sourceDigest||'');
  const digestVersion=!storedDigest||isV2SourceDigest(storedDigest)||isV3SourceDigest(storedDigest)?2:1;
  const reviewing=data.ledger.filter(isRunningLedgerRow).filter(row=>ids.has(row['活动ID']));
  const token=hash([sourceDigest,c.runningReview||null,reviewing.map(row=>[row._id,row['修订时间'],row['状态'],row['服务时长'],row['培训时长'],row['交通时长'],row['备注'],row['退回原因'],row['来源摘要']]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
  const ledgerRows=new Map(reviewing.map(row=>[row['报名行ID'],row]));
  const legacyEntries=Array.isArray(c.runningReview?.entries)?c.runningReview.entries:[];
  // 终审修改后的时长以台账 `FINAL:` 行为准，供已提交后的只读视图展示。
  const finalRows=new Map(finalLedgerEntries(data,ids).map(row=>[row.id,row]));
  // 补录人员不进初审名单（来源摘要也不含它们），单独列出来供负责人核对是否已加上。
  const supplements=supplementRowsOf(finalRows,data.registrations,jobs,actor);
  return {data,event,c,events,jobs,registrations,sourceDigest,token,canRecord,ledgerRows,finalRows,legacyEntries,digestVersion,supplements,
   canRecordReason:canRecordError?.message||(canRecord?'':'当前账号不能进行时长初审')};
 }
 const savedEntries=ctx=>[...new Map([
   ...ctx.legacyEntries.map(item=>[item.id,{row:null,entry:{...item}}]),
   ...[...ctx.ledgerRows.values()].map(row=>[row['报名行ID'],{row,entry:{id:row['报名行ID'],serviceHours:toNumber(row['服务时长']),trainingHours:toNumber(row['培训时长']),travelHours:toNumber(row['交通时长']),...decodeMeta(row['备注']),reason:row['退回原因']||'',sourceDigest:row['来源摘要']||''}}])
  ]).values()]
  .filter(({entry})=>ctx.registrations.some(row=>row._id===entry.id))
  .map(({row,entry})=>{
   const {sourceDigest,...item}=entry;
   if(ctx.c.runningReview?.status==='submitted'){
    const final=ctx.finalRows?.get(item.id)||ctx.c.finalHours?.rows?.find(line=>line.id===item.id);
    return {row,entry:final?{...item,serviceHours:final.serviceHours,trainingHours:final.trainingHours,travelHours:final.travelHours}:item};
   }
   return {row,entry:sourceDigest===recordDigest(ctx,item.id,isV2SourceDigest(sourceDigest)?2:1)?item:{...item,decision:'',evidenceChecked:false}};
  });
 const entriesOf=ctx=>savedEntries(ctx).map(({entry})=>entry);
 function itemsFor(ctx,items,{complete=false}={}){
  if(!Array.isArray(items)||items.length>5000||!items.length&&ctx.registrations.length)throw fail(400,'初审名单无效');
  const normalized=items.map(normalizeRunningItem),ids=new Set(normalized.map(row=>row.id));
  if(ids.size!==items.length||normalized.some(item=>!ctx.registrations.some(row=>row._id===item.id)))throw fail(409,'参与名单已变化，请刷新');
  if(complete&&(ids.size!==ctx.registrations.length||normalized.some(item=>!item.decision)))throw fail(409,'请完成全部岗位参与人员的初审');
  return normalized.sort((a,b)=>a.id.localeCompare(b.id));
 }
 async function persist(ctx,items,actor,status){
  const known=new Map(savedEntries(ctx).filter(({row})=>row).map(({row,entry})=>[entry.id,row]));
  const patches=[],appends=[];
  for(const item of items){
   const row=known.get(item.id)||ctx.ledgerRows.get(item.id);
   if(row)patches.push({row,patch:ledgerPatch(ctx,item,actor,status)});
   else appends.push(ledgerPatch(ctx,item,actor,status));
  }
  if(patches.length){const byRow=new Map(patches.map(line=>[line.row,line.patch]));await updateRows(WF.ledger,patches.map(line=>line.row),row=>byRow.get(row));}
  // 新行一次性批量追加：300+ 人的项目逐行提交会跨境往返数百次。
  if(appends.length)await appendRows(WF.ledger,appends);
 }
 const sign=(ctx,items,actor)=>createHmac('sha256',secret).update(JSON.stringify([ctx.event._id,ctx.token,items,actor])).digest('hex');
 /**
  * 模板行与 `matchRunningImport` 取同一来源：「岗位」优先活动行、回退报名行；
  * 「日期／时段」只认报名行。列值一旦与匹配逻辑分叉，模板自己就会传不回去。
  */
 function templateRows(ctx){
  const saved=new Map(entriesOf(ctx).map(item=>[item.id,item]));
  return ctx.registrations.map(reg=>{
   const job=ctx.jobs.find(row=>row['活动ID']===reg['活动ID'])||{};
   const defaults=runningHourDefaults(job),entry=saved.get(reg._id)||{};
   const hours=key=>entry[key]!==undefined?entry[key]:defaults[key]??'';
   return {姓名:reg['姓名']||'',学号:reg['学号']||'',岗位:job['岗位']||reg['岗位']||'',日期:reg['报名日期']||'',时段:reg['报名时段']||'',
    报名ID:reg._id||'',服务时长:hours('serviceHours'),培训时长:hours('trainingHours'),交通时长:hours('travelHours')};
  }).sort((a,b)=>`${a.日期} ${a.岗位} ${a.姓名}`.localeCompare(`${b.日期} ${b.岗位} ${b.姓名}`,'zh-Hans-CN'));
 }
 const view=ctx=>({token:ctx.token,canRecord:ctx.canRecord&&ctx.c.runningReview?.status!=='submitted',canRecordReason:ctx.c.runningReview?.status==='submitted'?'时长已提交主席团审核':ctx.canRecord?'':ctx.canRecordReason||'',status:ctx.c.runningReview?.status||'draft',entries:entriesOf(ctx),supplements:ctx.supplements||[],submittedAt:ctx.c.runningReview?.submittedAt||''});
 return {
  runningReview:async(id,actor,authorityEvents)=>view(await context(id,actor,false,authorityEvents)),
  runningTemplate:async(id,actor,authorityEvents)=>{
   const ctx=await context(id,actor,false,authorityEvents);
   if(!ctx.canRecord)throw fail(403,ctx.canRecordReason||'仅本项目负责人或超级管理员可以下载时长表模板');
   const name=String(ctx.event['活动名称']||'活动').replace(/[\\/:*?"<>|\r\n]+/g,' ').trim().slice(0,60)||'活动';
   return {buffer:await runningTemplateWorkbook(templateRows(ctx)),filename:`${name}-时长初审名单.xlsx`};
  },
  importRunningReview:async(id,rows,actor)=>{
   const ctx=await context(id,actor,true);
   return {token:ctx.token,items:matchRunningImport(rows,ctx.registrations,ctx.jobs,entriesOf(ctx))};
  },
  saveRunningReview:(id,body,actor)=>write(async()=>{
   const ctx=await context(id,actor,true);if(body.token!==ctx.token)throw fail(409,'名单或初审已更新，请刷新后再保存');
   const incoming=itemsFor(ctx,body.items),entries=new Map(entriesOf(ctx).map(item=>[item.id,item]));
   for(const item of incoming)entries.set(item.id,item);
   const keep=[...entries.values()].filter(item=>ctx.registrations.some(row=>row._id===item.id));
   // 只落本次提交涉及的行：整份名单一起写会让每次保存都产生数百次远程写入。
   // 旧配置首次迁移时保留未选中的历史明细，避免只保存一人就丢掉其余人。
   await persist(ctx,ctx.legacyEntries.length?keep:incoming,actor,ctx.c.runningReview?.status==='submitted'?'待批准':'草稿');
   const nowIso=new Date(now()).toISOString();
   ctx.c.runningReview={status:ctx.c.runningReview?.status==='submitted'?'submitted':'draft',entryCount:keep.length,updatedBy:actor,updatedAt:nowIso};
   await update(WF.events,ctx.event,{报名页配置:encodeHoursConfig(ctx.event,ctx.c,stateStore)});return {saved:true};
  }),
  previewRunningReview:async(id,body,actor)=>{
   const ctx=await context(id,actor,true);if(body.token!==ctx.token)throw fail(409,'名单或初审已更新，请刷新后重新预览');
   if(!ctx.registrations.length)throw fail(409,'没有可提交的参与记录');
   const items=itemsFor(ctx,body.items,{complete:true});
   return {token:ctx.token,previewToken:sign(ctx,items,actor),items,rows:items.map(item=>{const row=ctx.registrations.find(row=>row._id===item.id),job=ctx.jobs.find(job=>job['活动ID']===row['活动ID']);return {...item,name:row['姓名'],studentId:row['学号'],position:job['岗位']||job['活动名称'],date:row['报名日期']||job['报名日期'],slot:row['报名时段']||job['报名时段']};})};
  },
  // 初审提交后若发现漏了班次/人员（例如某场次状态没跟上项目），需要有受控的退回口，
 // 否则只能改数据库。退回保留已保存的台账明细，重新提交会重新走完整预览与签名。
 reopenRunningReview:(id,body,actor)=>write(async()=>{
  const data=await read(),event=data.events.find(row=>row._id===id);
  if(!event)throw fail(404,'活动不存在');
  const c=readHoursConfig(event,stateStore),current=c.runningReview||{};
  if(current.status!=='submitted')throw fail(409,'当前没有已提交的时长初审');
  if(['reviewing','exported'].includes(c.finalHours?.status))throw fail(409,'终审已开始或已完成，不能退回初审');
  const reason=typeof body?.reason==='string'?body.reason.trim():'';
  if(!reason)throw fail(400,'请填写退回原因');
  if(reason.length>500)throw fail(400,'退回原因不能超过500字');
  const events=projectEvents(data.events,event);
  let allowed=false,denied=null;
  for(const target of events){try{await authorize(target,actor);allowed=true;break;}catch(error){denied=denied||error;}}
  if(!allowed)throw denied||fail(403,'仅本项目负责人或主席团可以退回初审');
  const nowIso=new Date(now()).toISOString();
  c.runningReview={...current,status:'draft',reopenedBy:actor,reopenedAt:nowIso,reopenReason:reason,updatedBy:actor,updatedAt:nowIso};
  delete c.runningReview.submittedAt;delete c.runningReview.previewToken;
  await update(WF.events,event,{报名页配置:encodeHoursConfig(event,c,stateStore)});
  return {reopened:true};
 }),
 submitRunningReview:(id,body,actor)=>write(async()=>{
   // An identical lost-response retry only reads the already committed submission.
   const before=await context(id,actor);
   // 与查看、保存、预览使用同一项目授权；重试也必须重新检查当前权限。
   if(!before.canRecord)throw fail(403,before.canRecordReason);
   if(before.c.runningReview?.status==='submitted'){
    if(before.c.runningReview.previewToken===body.previewToken&&before.c.runningReview.submittedBy===actor&&hash(entriesOf(before).sort((a,b)=>a.id.localeCompare(b.id)).map(canonical))===hash((body.items||[]).map(normalizeRunningItem).sort((a,b)=>a.id.localeCompare(b.id)).map(canonical)))return {submitted:true};
    throw fail(409,'时长已提交，请刷新查看');
   }
   const ctx=before;if(body.token!==ctx.token)throw fail(409,'名单或初审已更新，请重新预览');
   const items=itemsFor(ctx,body.items,{complete:true});if(typeof body.previewToken!=='string'||body.previewToken!==sign(ctx,items,actor))throw fail(409,'请先预览最新完整时长表');
   if(!ctx.registrations.length)throw fail(409,'没有可提交的参与记录');
   await persist(ctx,items,actor,'待批准');
   const nowIso=new Date(now()).toISOString();
   ctx.c.runningReview={status:'submitted',entryCount:items.length,entriesDigest:hash(items.map(item=>item.id).sort()),submittedBy:actor,submittedAt:nowIso,sourceDigest:ctx.sourceDigest,previewToken:body.previewToken,updatedBy:actor,updatedAt:nowIso};
   await update(WF.events,ctx.event,{报名页配置:encodeHoursConfig(ctx.event,ctx.c,stateStore)});return {submitted:true};
  }),
 };
}
