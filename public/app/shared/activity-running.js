import {projectEvents} from './activity-projects.js';

const config=event=>{try{return JSON.parse(event['报名页配置']||'{}')??{};}catch{return {};}};

/**
 * 实时编辑把移除的空岗标为已归档，旧岗位编辑器标为已结束。两者都保留项目关联。
 * 只有完整岗位计划已移除该子岗，且没有参与依据时，报名名单、回退和时长审核才跳过它。
 * 客户端传入单项目详情，服务端先按项目圈定范围并额外核对签到记录。
 */
export function hoursProjectEvents(data,event){
 const events=event?projectEvents(data.events,event):data.events;
 const retired=row=>row['状态']==='已归档'||row['状态']==='已结束';
 if(!events.some(retired))return events;
 const parent=event||events.find(row=>config(row).bookingMode==='grouped');
 if(!parent?.['活动ID'])return events;
 const c=config(parent),plan=c.positionPlan;
 if(!c.workspaceSubmission||c.bookingMode!=='grouped'||c.parentActivityId||
    plan?.complete!==true||!plan.groupId||!Array.isArray(plan.eventIds)||!plan.eventIds.length)return events;
 const active=new Set(plan.eventIds);
 // 计划缺行或岗位标识重复时，保留原始范围交由状态检查拦截。
 const members=new Map(events.map(row=>[row['活动ID'],config(row)]));
 const isChild=id=>{
  const child=members.get(id);
  return child?.parentActivityId===parent['活动ID']&&child.ordinary?.groupId===plan.groupId&&child.bookingMode!=='grouped';
 };
 if(members.size!==events.length||active.size!==plan.eventIds.length||plan.eventIds.some(id=>!id||!isChild(id)))return events;
 const evidence=new Set();
 for(const rows of [data.registrations,data.checkins,data.ledger]){
  for(const row of rows||[])evidence.add(row['活动ID']);
 }
 return events.filter(row=>{
  const id=row['活动ID'];
  if(!retired(row)||!id||id===parent['活动ID']||active.has(id)||evidence.has(id))return true;
  return !isChild(id)||Boolean(members.get(id).sourceActivityIds?.length);
 });
}

/** Resolve a participation to exactly one position; ambiguous source rows stay unassigned. */
export function runningPositions(data){
 return hoursProjectEvents(data).filter(event=>config(event).bookingMode!=='grouped');
}

/** 空岗位表示尚未选择。过期岗位或没有岗位的已提交请求不能改投其他岗位。 */
export function canResumeManualHoursDraft(positions,draft,hasPending=false){
 if(!draft||hasPending&&!draft.submitted)return false;
 if(draft.eventId==='')return positions.length>1&&!draft.submitted;
 return Boolean(draft.eventId)&&positions.some(row=>row.id===draft.eventId);
}

export function manualHoursClosePrompt(saved){
 return {
  title:'关闭人员补录窗口？',
  description:saved?'本次填写保留在当前浏览器会话中，再次打开可继续核对。':'未能确认本次填写已保存在浏览器中，关闭后可能无法恢复。',
  confirmLabel:'关闭窗口',
 };
}

const clockLabel=value=>value.replace(/^(\d{1,2}:\d{2}):00$/,'$1');

/** 岗位行的时段可能已包含完整起止日期。只合并同一天，跨天保留两个日期。 */
export function registrationTimeLabel(date,slot){
 const day=String(date??'').trim(),range=String(slot??'').trim();
 const match=range.match(/^(\d{4}-\d{2}-\d{2}) (\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—~至]\s*(\d{4}-\d{2}-\d{2}) (\d{1,2}:\d{2}(?::\d{2})?)$/);
 if(match&&(!day||day===match[1])){
  const [,startDate,start,endDate,end]=match;
  const separator=startDate===endDate?'—':` — ${endDate} `;
  return `${startDate} ${clockLabel(start)}${separator}${clockLabel(end)}`;
 }
 return day&&range.includes(day)?range:[day,range].filter(Boolean).join(' ');
}
/**
 * 岗位选项文案：岗位名在前，日期时段与地点只作补充。
 *
 * 分岗位活动的各岗位行往往共用同一个「地点」（同一校区），以地点打头会让多个选项
 * 文字完全一致——操作人分不出差别，只能接受下拉默认值，补录就全部落在第一岗位。
 * 服务端 `lib/events/final-hours.js` 也用此函数生成终审页的岗位列表。
 */
export function positionOptionLabel(event){
 const row=event||{},name=String(row['岗位']||row['活动名称']||'').trim();
 const slot=registrationTimeLabel(row['报名日期'],row['报名时段']);
 const place=String(row['地点']||'').trim(),extra=[slot,place&&!slot.includes(place)?place:''].filter(Boolean).join(' · ');
 return [name,extra].filter(Boolean).join(' · ')||'未命名岗位';
}
/**
 * 时段规范化：`14:00:00-16:00:00`（岗位行配置）与 `14:00—16:00`（报名页）指向同一场，
 * 但字符串不同。补录直接用岗位行时段写入台账，合并时按字符串去重就失效，
 * 「正式工作日期」会把同一场列出两遍。统一成报名页的写法后再比较与展示。
 */
export function normalizeTimeRange(text){
 return String(text??'').replace(/(\d{1,2}:\d{2}:\d{2})\s*[-–—~至]\s*(\d{1,2}:\d{2}:\d{2})/g,
  (_,start,end)=>`${clockLabel(start)}—${clockLabel(end)}`);
}
export function runningParticipants(data,positionId,entries=[]){
 const jobs=runningPositions(data);
 // 补录行（`WMH-`）由主席团在终审里单独确认，不进初审名单：它们没有初审台账行，
 // 混进来只会按岗位预设时长显示，把补录时填的实际时长顶掉。
 return data.registrations.filter(row=>!String(row['报名ID']||'').startsWith('WMH-')&&['已确认','已签到'].includes(row['报名状态'])&&row['请假状态']!=='已批准').flatMap(row=>{
  const matches=jobs.filter(event=>event['活动ID']===row['活动ID']||(config(event).sourceActivityIds||[]).includes(row['活动ID']));
  if(matches.length!==1||matches[0]['活动ID']!==positionId)return [];
  const ledger=data.ledger.filter(entry=>entry['报名行ID']===row._id&&entry['活动ID']===row['活动ID']);
  // Final approval is not the director's first review. No inferred first-round result.
  const firstReview=entries.find(item=>item.id===row._id);
  return [{registration:row,entry:ledger.length===1?ledger[0]:null,firstReview,review:firstReview?.decision==='pass'?'初审通过':firstReview?.decision==='fail'?'初审不通过':'待初审',ambiguous:ledger.length>1}];
 });
}
export function runningHours(entry){
 if(!entry)return '—';
 return ['服务时长','培训时长','交通时长'].map((key,index)=>`${['服务','培训','交通'][index]} ${entry[key]??'—'}`).join(' · ');
}
const numeric=value=>{
 if(value===undefined||value===null)return undefined;
 if(typeof value==='string'&&value.trim()==='')return undefined;
 const number=Number(value);
 return Number.isFinite(number)?number:undefined;
};
/**
 * 岗位配置的预设时长：岗位自身 → 活动行字段 → 活动级默认。
 * 用于时长初审自动带出，避免负责人逐人手填或留下 0/0/0 的空表。
 */
export function runningHourDefaults(event){
 const settings=event?config(event):{},hours=settings.positionHours||{};
 return {
  serviceHours:numeric(hours.serviceHours)??numeric(event?.['服务时长'])??numeric(settings.service),
  trainingHours:numeric(hours.trainingHours)??numeric(event?.['培训时长'])??numeric(settings.training),
  travelHours:numeric(hours.travelHours)??numeric(event?.['交通时长'])??numeric(settings.travel),
 };
}
/** 未初审时展示岗位预设的服务/培训/交通时长，而不是一个破折号。 */
export function runningPresetHours(defaults){
 const preset=defaults&&['serviceHours','trainingHours','travelHours'].some(key=>defaults[key]!==undefined);
 if(!preset)return '—';
 return [['serviceHours','服务'],['trainingHours','培训'],['travelHours','交通']].map(([key,label])=>`${label} ${defaults[key]??'—'}`).join(' · ');
}
/**
 * 尚未给出初审结果的记录排到最前，已审核的保持原顺序。
 *
 * 上传或重新打开名单时，负责人要处理的是还没判定的人；已通过的混在中间会把
 * 未处理的人挤到需要滚动才能看到的位置。判定为「未审核」即 decision 为空。
 */
export function pendingReviewFirst(items,decisionOf=item=>item?.decision){
 const pending=[],settled=[];
 for(const item of items)(decisionOf(item)?settled:pending).push(item);
 return [...pending,...settled];
}
