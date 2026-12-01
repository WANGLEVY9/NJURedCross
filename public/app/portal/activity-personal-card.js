import {h} from '../core/dom.js';
import {request,getSessionState} from '../core/api.js';
import {button,definitionList,notice,skeletonBlock} from '../ui/primitives.js';
import {openFeedbackDrawer} from './feedback-drawer.js';
import {registrationOutcome} from '../shared/registration-outcome.js';

export function personalActivityCard(records,{ended=false,feedbacks=[],activityId='',onRefresh=async()=>{}}={}){
 return h('section',{class:'panel','aria-label':'我的参与进度'},h('div',{class:'panel__body stack-3'},h('h3',{class:'t-h3',text:'我的参与进度'}),
  ...records.map(row=>h('article',{class:'stack-2'},definitionList([
   ['我的报名状态',registrationOutcome(row).label],['岗位与时间',[row.position,row.date,row.slot].filter(Boolean).join(' · ')||'以活动安排为准'],
   ['我的时长',row.hours?.summarySynced?'已入账':row.hours?.hours?'处理中 · 已核定':'处理中'],
   ...(row.hours?.hours?[['核定时长',`服务 ${row.hours.hours.serviceHours} 小时 · 培训 ${row.hours.hours.trainingHours} 小时 · 交通 ${row.hours.hours.travelHours} 小时`]]:[]),
   ['时长进度',row.hours?.label||row.entryStatus||'待负责人确认'],['下一步',registrationOutcome(row).next],
  ]),row.reason?notice(row.reason,{tone:'neutral'}):null)),
  ...(!records.length?[h('p',{text:'暂无本活动的报名记录。'})]:[]),
  ...(ended&&records.length?[
   ...(feedbacks===null?[notice('反馈记录暂时无法读取，请重试后核对。',{tone:'warning'}),button({label:'重试加载反馈',onClick:onRefresh})]:feedbacks.map(item=>h('article',{class:'stack-2'},h('p',{text:'已填写反馈，可修改'}),h('p',{class:'feedback-item__content',text:item.content}),button({label:'修改反馈',variant:'secondary',onClick:()=>openFeedbackDrawer({existingFeedback:item,onSaved:onRefresh})})))),
   button({label:'提交活动反馈',variant:'secondary',onClick:()=>openFeedbackDrawer({category:'活动',activityId,onSaved:onRefresh})}),h('p',{class:'t-caption',text:'可选择本次活动，向负责人反馈现场体验。'})]:[])));
}
/** Uses the existing account-scoped endpoint; never match a participant by name. */
export function withPersonalActivity(page,event){
 if(!getSessionState().authenticated)return page;
 const slot=h('div',{},skeletonBlock('120px'));page.node.querySelector('.stack-5')?.prepend(slot);
 const ids=new Set([event.workflowId,event.eventId,event.id,...(event.sessions||[]).flatMap(s=>[s.workflowId,s.sessionId])].filter(Boolean).map(id=>String(id).replace(/^workflow:/,'')));
 let disposed=false;const previousDispose=page.dispose;
 async function load(){
  try{
   const ended=event.status==='已结束';
   const [data,ownFeedback]=await Promise.all([request('/api/portal/workflow/me'),ended?request('/api/public/feedback/mine',{fresh:true}).catch(()=>null):null]);
   if(disposed)return;
   const feedbacks=ownFeedback?ownFeedback.feedbacks.filter(item=>item.category==='活动'&&ids.has(String(item.activityId).replace(/^workflow:/,''))):null;
   slot.replaceChildren(personalActivityCard(data.registrations.filter(r=>ids.has(r.eventId)),{ended,feedbacks,activityId:event.eventId||(event.workflowId?'workflow:'+event.workflowId:event.id||''),onRefresh:load}));
  }
  catch{if(!disposed)slot.replaceChildren(notice('个人参与进度暂时无法加载',{tone:'warning'}),button({label:'重试加载参与进度',onClick:load}));}
 }
 void load();return {...page,dispose:()=>{disposed=true;previousDispose?.();}};
}
