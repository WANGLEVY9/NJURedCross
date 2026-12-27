/** General multi-session activities. Parent controls are separate from immutable approved sessions. */
import {specialSessionDeadline} from '../../public/app/shared/special-activity.js';
export const ORDINARY_GROUP_TABLE='网站普通活动项目表';
export const ORDINARY_GROUP_COLUMNS=['活动组ID','活动名称','负责人账号ID','班次数','报名截止','报名开关','状态','修改人','更新时间'];
const fail=message=>Object.assign(new Error(message),{statusCode:409});
export function ordinaryConfig(row){try{return JSON.parse(row['报名页配置']||'{}').ordinary||null;}catch{return null;}}
export function publicOrdinarySession(row){const c=ordinaryConfig(row);return c?Object.fromEntries(['groupId','start','end','campus','hoursPending','registrationMode','cancelMode'].map(k=>[k,c[k]])):null;}
export function sessionWindow(row){const c=ordinaryConfig(row);if(c)return {start:c.start,end:c.end};try{return JSON.parse(row['报名页配置']||'{}').blood||null;}catch{return null;}}
/** Every time window an activity can be booked in; the first entry keeps the legacy sessionWindow contract. */
export function sessionWindows(row){
 let config;try{config=JSON.parse(row['报名页配置']||'{}');}catch{return [];}
 if(!config||typeof config!=='object'||Array.isArray(config))return [];
 const windows=[];
 const add=(start,end)=>{
  if(typeof start!=='string'||typeof end!=='string'||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(end)<=Date.parse(start))return;
  if(!windows.some(window=>window.start===start&&window.end===end))windows.push({start,end});
 };
 // Jobs are the actual bookable sessions of a grouped project. Its parent
 // window is an outer range and would otherwise overlap every sibling job.
 const positions=[...(config.positionPlan?.positions||[]),...(config.positionDraft?.positions||[])];
 if(positions.length)for(const position of positions)add(position.start,position.end);
 else{
  if(config.ordinary)add(config.ordinary.start,config.ordinary.end);
  if(config.blood)add(config.blood.start,config.blood.end);
  if(config.window)add(config.window.start,config.window.end);
 }
 if(!positions.length&&config.special?.v===1&&Array.isArray(config.special.dates)&&Array.isArray(config.special.places)){
  for(const date of config.special.dates)for(const place of config.special.places)for(const period of place.periods||[])add(`${date}T${period.start}:00+08:00`,`${date}T${period.end}:00+08:00`);
 }
 return windows;
}
export function ordinaryRegistrationOpen(row,now=Date.now()){
 if(!ordinaryConfig(row))return true;
 let settings;try{settings=JSON.parse(row['报名页配置']||'{}');}catch{return false;}
 if(settings.publishAt&&(!Number.isFinite(Date.parse(settings.publishAt))||Date.parse(settings.publishAt)>now))return false;
 const c=row.registrationControl;
 const ownDeadline=specialSessionDeadline(row);
 if(ownDeadline)return Boolean(c&&c.enabled&&now<Date.parse(ownDeadline)&&now<Date.parse(ordinaryConfig(row).start));
 return Boolean(c&&c.enabled&&Number.isFinite(Date.parse(c.deadline))&&now<Date.parse(c.deadline)&&now<Date.parse(ordinaryConfig(row).start));
}
export function validateOrdinarySession(input,date){
 if(!input||typeof input!=='object'||Array.isArray(input))throw fail('普通班次配置无效');
 const {groupId,start,end,campus,hoursPending}=input;
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(groupId||'')||campus&&!['鼓楼','仙林','浦口','苏州'].includes(campus)||typeof hoursPending!=='boolean')throw fail('活动组、校区或时长规则无效');
 for(const value of [start,end])if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+08:00$/.test(value||'')||!Number.isFinite(Date.parse(value))||new Date(Date.parse(value)+8*3600000).toISOString().slice(0,19)!==value.slice(0,19))throw fail('普通班次起止时间无效');
 if(start.slice(0,10)!==date)throw fail('普通班次开始日期无效');
 if(Date.parse(end)<=Date.parse(start))throw fail('结束时间必须晚于开始时间');
 return {groupId,start,end,campus,hoursPending,registrationMode:'direct',cancelMode:'review'};
}
export function attachOrdinaryControls(events,groups){
 // Index once for the whole catalogue. A duplicate must never silently select
 // the first or last project's signup settings.
 const byGroup=new Map();
 for(const group of groups){
  const id=group['活动组ID'];
  byGroup.set(id,byGroup.has(id)?null:group);
 }
 return events.map(row=>{
  const config=ordinaryConfig(row);if(!config)return row;
  const g=byGroup.get(config.groupId);
  if(!g)return {...row,relationshipError:true,relationshipIssueCodes:[g===null?'duplicate_group_row':'group_record_missing']};
  return {...row,组织类别:g['组织类别']||row['组织类别'],活动地区:g['活动地区']||row['活动地区'],registrationControl:{deadline:g['报名截止'],published:g['状态']==='已发布',enabled:g['报名开关']==='开放'&&g['状态']==='已发布',groupName:g['活动名称']}};
 });
}
