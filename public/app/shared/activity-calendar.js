import {activityKind} from './activity-taxonomy.js';
export const calendarToday=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
export const calendarAddDays=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
export const calendarMonday=day=>calendarAddDays(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7));
const text = value => typeof value === 'string' ? value.trim() : '';
function config(event) {
 try {
  const raw = JSON.parse(event['报名页配置'] || '{}');
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
 } catch { return {}; }
}
function validDay(day) {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
 const stamp = Date.parse(day + 'T00:00:00Z');
 return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === day;
}
function datedSpan(span) {
 const start = text(span?.start).slice(0, 10);
 const end = text(span?.end || span?.start).slice(0, 10);
 return validDay(start) && validDay(end) && start <= end;
}
/** Routine programmes stay in their dedicated boards, including dated generated shifts. */
export function calendarActivityAllowed(event){
 if (!event || typeof event !== 'object' || Array.isArray(event)) return false;
 const c=config(event),category=activityKind({center:event['组织类别']||c.center,type:event['活动类别']});
 return !(c.longTerm||c.recurringDuty||c.blood||c.source?.kind==='generated_blood'||['province-service','component-donation'].includes(c.special?.type)||category==='献血车专项'||event['活动类别']==='献血车志愿服务');
}
export function calendarEntries(events,from,to){
 if (!Array.isArray(events) || !validDay(from) || !validDay(to) || from > to) return [];
 // Ignore broken shifts independently. A parent with no usable shifts must
 // not suppress the valid child rows in the same catalogue.
 const rows = [];
 const parents = new Set();
 for (const event of events) {
  if (!calendarActivityAllowed(event) || !text(event._id)) continue;
  const c = config(event);
  const positions = c.positionPlan?.positions || c.positionDraft?.positions;
  const date = event['报名日期'];
  const spans = Array.isArray(positions) && positions.length
   ? positions.filter(datedSpan)
   : [c.ordinary || c.window || { start: date, end: date }].filter(datedSpan);
  if (!spans.length) continue;
  if (Array.isArray(positions) && positions.length && event['活动ID']) parents.add(event['活动ID']);
  rows.push({ event, c, spans });
 }
 const items=[];
 for (const { event: e, c, spans } of rows) {
  if (c.parentActivityId && parents.has(c.parentActivityId)) continue;
  const days=new Map();
  for(const span of spans){
   const start = text(span.start).slice(0, 10), end = text(span.end || span.start).slice(0, 10);
   for(let date=start<from?from:start;date<=end&&date<=to;date=calendarAddDays(date,1)){
    if(!days.has(date))days.set(date,[]);days.get(date).push(span);
   }
  }
  for(const [date,spans]of days){
   const times=spans.map(p=>[text(p.start).slice(11,16),text(p.end).slice(11,16)]).filter(([a,b])=>a&&b);
   const time=times.length?[times.map(t=>t[0]).sort()[0],times.map(t=>t[1]).sort().at(-1)].join('–'):text(e['报名时段'])||'时间待定';
   items.push({
    id: e._id, date, name: text(e['活动名称']) || '未命名活动',
    category: activityKind({center:e['组织类别']||c.center,type:e['活动类别']}),
    region: text(e['活动地区']) || text(c.region), status: text(e['状态']),
    time: time === '00:00–23:59' ? '全天' : time, location: text(e['地点']), positions: spans.length,
   });
  }
 }
 return items.sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time)||a.name.localeCompare(b.name));
}

/** Calendar-only grouping: repeated daily rows share a title, category and region. */
export const calendarActivityName=name=>String(name||'').replace(/^(?:\d{4}[-./年])?\d{1,2}[-./月]\d{1,2}(?:[-—~至]\d{1,2})?日?\s*/, '').trim();
const seriesKey=item=>JSON.stringify([calendarActivityName(item.name),item.category||'',item.region||'',item.name==='未命名活动'?item.id:'']);
export function calendarWeekLayout(entries,monday){
 const groups=new Map(),runs=[];
 for(const item of entries){const key=seriesKey(item);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
 for(const items of groups.values()){
  items.sort((a,b)=>a.date.localeCompare(b.date));let run;
  for(const item of items){if(run&&(run.end===item.date||calendarAddDays(run.end,1)===item.date)){run.end=item.date;run.items.push(item);}else{run={...item,name:item.name,start:item.date,end:item.date,items:[item]};runs.push(run);}}
 }
 const sunday=calendarAddDays(monday,6),spans=runs.filter(r=>r.start!==r.end&&r.start<=sunday&&r.end>=monday).map(r=>{
  const start=r.start<monday?monday:r.start,end=r.end>sunday?sunday:r.end;
  return {...r,name:calendarActivityName(r.name),start,end,actualStart:r.start,actualEnd:r.end,column:Math.round((Date.parse(start)-Date.parse(monday))/86400000)+1,length:Math.round((Date.parse(end)-Date.parse(start))/86400000)+1,continuesBefore:r.start<monday,continuesAfter:r.end>sunday};
 }).sort((a,b)=>a.column-b.column||b.length-a.length||a.name.localeCompare(b.name));
 const singles=runs.filter(r=>r.start===r.end&&r.start>=monday&&r.start<=sunday);
 return {spans,singles};
}
