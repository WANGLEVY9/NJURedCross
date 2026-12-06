import {bloodWeekStart,bloodWeekEnd} from '../../public/app/shared/activity-projects.js';
import {ORDINARY_GROUP_TABLE} from './ordinary-groups.js';

import {DUTY_NAME,DUTY_CAPACITY,DUTY_CAPACITY_OPTIONS,specialSessionDeadline} from '../../public/app/shared/special-activity.js';
import {noticeTemplate} from '../../public/app/shared/activity-management.js';
export {DUTY_NAME};
const KEY='recurring:province-publicity-duty';
const addDays=(date,count)=>new Date(Date.parse(date+'T00:00:00Z')+count*86400000).toISOString().slice(0,10);
const slotKey=(date,start)=>`${date}|${start}`;
const normalizeOverrides=(value)=>{
 if(value===undefined||value===null)return {};
 if(typeof value!=='object'||Array.isArray(value))throw Object.assign(Error('每班名额配置无效'),{statusCode:400});
 const out={};
 for(const [key,raw] of Object.entries(value)){
  if(!/^DUTY-\d{4}-\d{2}-\d{2}-(?:09|14)$/.test(key))throw Object.assign(Error('每班名额配置无效'),{statusCode:400});
  if(!DUTY_CAPACITY_OPTIONS.includes(Number(raw)))throw Object.assign(Error('每班名额无效，请选择 1 或 2 人'),{statusCode:400});
  out[key]=Number(raw);
 }
 return out;
};
const occupiesSlot=row=>['待筛选','已确认','已签到'].includes(String(row?.['报名状态']||''));
/** Materialize normal workflow rows under its existing write lock. Never touch the municipal source table. */
export function createRecurringDuty({rows,append,update,prepare,approveHash,assignApproval,store,now,eventsTable,registrationsTable,evidenceTables}){
 const status=()=>{
  const stored=store.information(KEY)||{};
  const storedCapacity=DUTY_CAPACITY_OPTIONS.includes(Number(stored.capacity))?Number(stored.capacity):DUTY_CAPACITY;
  const capacity=stored.capacityVersion>=2?storedCapacity:Math.max(storedCapacity,DUTY_CAPACITY);
  return {enabled:false,mode:'rolling',weeks:[],overrides:{},...stored,capacity,capacityVersion:Number(stored.capacityVersion||1),availableCapacity:DUTY_CAPACITY_OPTIONS,currentWeek:bloodWeekStart(new Date(now()+8*3600000).toISOString().slice(0,10))};
 };
 async function generate(){
  const settings=status();if(!settings.enabled)return {generated:0};
  const today=new Date(now()+8*3600000).toISOString().slice(0,10),monday=bloodWeekStart(today);
  const capacityFor=eventId=>settings.overrides?.[eventId]??settings.capacity;
  const stored=await rows(eventsTable),groups=await rows(ORDINARY_GROUP_TABLE);let generated=0;
  const registrations=registrationsTable?await rows(registrationsTable):[];
  let protectedActivities;
  async function applyCapacity(row,groupId,target){
   const config=JSON.parse(row['报名页配置']||'{}');
   // Only adjust intact managed shifts that can still accept bookings.
   // Historical capacity participates in hours evidence hashes and must stay frozen.
   const deadline=specialSessionDeadline(row);
  if(!DUTY_CAPACITY_OPTIONS.includes(target)||config.recurringDuty!==true||config.special?.rootId!=='PROVINCE-PUBLICITY-DUTY'||config.ordinary?.groupId!==groupId||row['状态']!=='报名中'||!DUTY_CAPACITY_OPTIONS.includes(Number(row['容量']))||Number(row['容量'])===target||Number(config.capacity)!==Number(row['容量'])||config.registrationLimit!==undefined&&Number(config.registrationLimit)!==Number(row['容量'])||config.runningReview||config.finalHours||!deadline||Date.parse(deadline)<=now()||row['批准摘要']!==approveHash(row))return;
   if(!protectedActivities)protectedActivities=new Set((await Promise.all(evidenceTables.map(rows))).flat().map(entry=>entry['活动ID']));
    if(protectedActivities.has(row['活动ID']))return;
  const occupied=registrations.filter(registration=>registration['活动ID']===row['活动ID']&&occupiesSlot(registration)).length;
   if(occupied>target)return;
   const next={...config,capacity:target,...(config.registrationLimit!==undefined?{registrationLimit:target}:{})};
   const patch={容量:String(target),报名页配置:JSON.stringify(next)};
   if(row['通知草稿']===noticeTemplate(config))patch['通知草稿']=noticeTemplate(next);
   patch['批准摘要']=approveHash({...row,...patch});
   await update(eventsTable,row,patch);Object.assign(row,patch);
  }
  // Manual selections stay fixed; rolling mode extends the three-week horizon.
  const starts=settings.mode==='manual'?settings.weeks.filter(day=>day>=monday).sort():Array.from({length:3},(_,i)=>addDays(monday,i*7));
  for(const start of starts){
   const groupId='DUTY-'+start;
   const matches=groups.filter(g=>g['活动组ID']===groupId);if(matches.length>1)throw Error('省红会值班活动组重复，请核对');
   let group=matches[0];
   const published=group?.['状态']==='已发布';
   const members=stored.filter(e=>JSON.parse(e['报名页配置']||'{}').ordinary?.groupId===groupId);
   if(store.get(`schedule:PROVINCE-PUBLICITY-DUTY:${start}:hours-archive`)||members.some(e=>JSON.parse(e['报名页配置']||'{}').workspaceRemoval))continue;
   const dates=Array.from({length:5},(_,i)=>addDays(start,i));
   if(!dates.length)continue;
   if(!group)group=await append(ORDINARY_GROUP_TABLE,{活动组ID:groupId,活动名称:DUTY_NAME,组织类别:'排班专项',活动地区:'南京地区',负责人账号ID:settings.actor,班次数:dates.length*2,报名截止:dates.at(-1)+'T09:00:00+08:00',报名开关:'关闭',状态:'草稿',修改人:settings.actor,更新时间:new Date(now()).toISOString()});
   for(const date of dates)for(const [startTime,endTime]of [['09:00','12:00'],['14:00','17:00']]){
    const activityId=`DUTY-${date}-${startTime.slice(0,2)}`;
    const found=stored.filter(e=>e['活动ID']===activityId);if(found.length>1)throw Error('省红会值班班次重复，请核对');if(found.length){await applyCapacity(found[0],groupId,capacityFor(activityId));continue;}
    let row=prepare({name:DUTY_NAME,category:'排班专项',center:'排班专项',region:'南京活动',date,slot:startTime+'-'+endTime,position:'省红会组宣部',location:'省红会组宣部',capacity:capacityFor(activityId),serviceHours:3,trainingHours:1,travelHours:1,work:'服务地址：江苏省红十字会，上海路15号银城大厦8楼。协助组宣部老师完成信息统计与收集等工作。服务满20小时可向省红会组宣部申请相关证明。',ordinary:{groupId,start:`${date}T${startTime}:00+08:00`,end:`${date}T${endTime}:00+08:00`,campus:'',hoursPending:false}});
    const c=JSON.parse(row['报名页配置']);c.special={v:1,type:'schedule',rootId:'PROVINCE-PUBLICITY-DUTY',week:start,cutoffMinutes:1440};c.recurringDuty=true;
    Object.assign(row,{活动ID:activityId,负责人账号ID:settings.actor,申请版本:'1',批准版本:'1',状态:'报名中',审批人:settings.actor,审批时间:new Date(now()).toISOString(),创建时间:new Date(now()).toISOString(),报名页配置:JSON.stringify(c)});
    row=await assignApproval(row);
    row=Object.fromEntries(Object.entries(row).map(([key,value])=>[key,String(value??'')]));
    row['批准摘要']=approveHash(row);
    stored.push(await append(eventsTable,row));generated++;
   }
   await update(ORDINARY_GROUP_TABLE,group,{状态:'已发布',班次数:dates.length*2,报名开关:published?group['报名开关']:'开放',更新时间:new Date(now()).toISOString()});
  }
  return {generated,through:starts.length?bloodWeekEnd(starts.at(-1)):null};
 }
  return {status,generate,async shifts(){
  // Per-slot editing needs the real rows: reconstructing the grid on the client would
  // miss legacy shifts and could offer a slot whose capacity is already locked.
  const settings=status(),events=await rows(eventsTable),registrations=registrationsTable?await rows(registrationsTable):[];
  const protectedActivities=new Set((await Promise.all(evidenceTables.map(rows))).flat().map(entry=>entry['活动ID'])),out=[];
  for(const row of events){
   let config;try{config=JSON.parse(row['报名页配置']||'{}');}catch{continue;}
   if(config.recurringDuty!==true||config.special?.rootId!=='PROVINCE-PUBLICITY-DUTY')continue;
   const week=String(config.special?.week||'');
   if(!week||week<settings.currentWeek)continue;
   const id=String(row['活动ID']||''),capacity=Number(row['容量']),deadline=specialSessionDeadline(row);
   const occupied=registrations.filter(registration=>registration['活动ID']===id&&occupiesSlot(registration)).length;
   let reason='';
   if(row['状态']!=='报名中')reason='报名已关闭';
   else if(!DUTY_CAPACITY_OPTIONS.includes(capacity)||Number(config.capacity)!==capacity||config.registrationLimit!==undefined&&Number(config.registrationLimit)!==capacity)reason='名额已被单独调整';
   else if(protectedActivities.has(id)||config.runningReview||config.finalHours)reason='已进入审核或已生成时长';
   else if(occupied>=2)reason='已有 2 人报名';
   else if(!deadline||Date.parse(deadline)<=now())reason='已过报名截止';
   out.push({id,date:row['报名日期'],slot:row['报名时段']||'',week,capacity:DUTY_CAPACITY_OPTIONS.includes(capacity)?capacity:null,occupied,editable:!reason,reason});
  }
  return out.sort((a,b)=>a.id.localeCompare(b.id));
 },async configure(input,actor){
  if(!input||typeof input.enabled!=='boolean'||Object.keys(input).some(k=>!['enabled','mode','weeks','capacity','capacityVersion','overrides'].includes(k))||input.mode!==undefined&&!['rolling','manual'].includes(input.mode)||input.weeks!==undefined&&(!Array.isArray(input.weeks)||input.weeks.length>52||new Set(input.weeks).size!==input.weeks.length||input.weeks.some(day=>typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day+'T00:00:00Z'))||new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day||bloodWeekStart(day)!==day))||input.capacity!==undefined&&!DUTY_CAPACITY_OPTIONS.includes(Number(input.capacity))||input.capacityVersion!==undefined&&![1,2].includes(Number(input.capacityVersion)))throw Object.assign(Error('值班周次或每班名额配置无效'),{statusCode:400});
  const old=status(),startDate=new Date(now()+8*3600000).toISOString().slice(0,10);
  const overrides=normalizeOverrides(input.overrides??old.overrides),capacity=Number(input.capacity??old.capacity);
  const next={...old,enabled:input.enabled,mode:input.mode??old.mode,weeks:input.weeks??old.weeks,actor,startDate:old.startDate||startDate,capacity,capacityVersion:Number(input.capacityVersion??old.capacityVersion??2),overrides};
  const events=await rows(eventsTable),registrations=registrationsTable?await rows(registrationsTable):[];
  const protectedActivities=new Set((await Promise.all(evidenceTables.map(rows))).flat().map(entry=>entry['活动ID']));
  for(const row of events){
   let config;try{config=JSON.parse(row['报名页配置']||'{}');}catch{continue;}
   if(config.recurringDuty!==true||config.special?.rootId!=='PROVINCE-PUBLICITY-DUTY'||row['状态']!=='报名中'||!DUTY_CAPACITY_OPTIONS.includes(Number(row['容量']))||protectedActivities.has(row['活动ID']))continue;
   // Keep this guard aligned with applyCapacity: shifts that are past the cutoff, already
   // resized by hand, or under review are never rewritten, so their bookings must not block
   // an otherwise valid save of the whole schedule.
   const deadline=specialSessionDeadline(row);
   if(Number(config.capacity)!==Number(row['容量'])||config.registrationLimit!==undefined&&Number(config.registrationLimit)!==Number(row['容量'])||config.runningReview||config.finalHours||!deadline||Date.parse(deadline)<=now())continue;
   const target=overrides[String(row['活动ID']||'')]??capacity;
   const occupied=registrations.filter(registration=>registration['活动ID']===row['活动ID']&&occupiesSlot(registration)).length;
   if(occupied>target)throw Object.assign(Error(`${row['报名日期']} ${row['报名时段']||''} 已有 ${occupied} 人报名，不能把名额调到 ${target} 人`),{statusCode:409});
  }
  store.setInformation(KEY,next);
  // Stop/reopen only unarchived weeks; registration and evidence rows are retained.
  const groups=await rows(ORDINARY_GROUP_TABLE);
  for(const group of groups.filter(g=>String(g['活动组ID']).startsWith('DUTY-')&&g['状态']==='已发布')){
   const members=events.filter(e=>JSON.parse(e['报名页配置']||'{}').ordinary?.groupId===group['活动组ID']);
   const openWeeks=next.mode==='manual'?next.weeks:Array.from({length:3},(_,i)=>addDays(next.currentWeek,i*7));
   if(members.length&&members.every(e=>!JSON.parse(e['报名页配置']||'{}').workspaceRemoval&&!store.get(`schedule:PROVINCE-PUBLICITY-DUTY:${bloodWeekStart(e['报名日期'])}:hours-archive`)))await update(ORDINARY_GROUP_TABLE,group,{报名开关:input.enabled&&openWeeks.includes(String(group['活动组ID']).slice(5))?'开放':'关闭'});
  }
  if(input.enabled)await generate();return {...status(),capacity:next.capacity,overrides:next.overrides};
 }};
}
