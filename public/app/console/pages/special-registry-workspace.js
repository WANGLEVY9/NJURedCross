import {registryOpenStatus} from '../../shared/special-activity.js';
import {searchField} from '../../ui/search-field.js';
import {h,append} from '../../core/dom.js';
import {request,getSessionState,downloadFile} from '../../core/api.js';
import {button,field,notice,definitionList,badge} from '../../ui/primitives.js';
import {openDrawer,confirmAction} from '../../ui/overlay.js';
import {reportError} from '../../core/toast.js';
import {serviceWorkspace} from './activity-service.js';
import {hoursWorkspace} from './hours-workspace.js';
import {editAdminActivityInformation} from './activity-admin-information.js';

export function specialRegistryWorkspace({event,data,onChanged}){
 const root=`/api/volunteer/workflow/events/${encodeURIComponent(event._id)}`,node=h('div',{class:'activity-legacy-workspace special-registry-workspace'}),toolbar=h('div',{class:'registry-stage-nav','aria-label':'登记项目阶段'}),body=h('div',{class:'activity-registration-content stack-3 registry-stage-content'}),user=getSessionState().user,actor=user?.accountId||user?.username,superAdmin=user?.role==='super_admin';
 let config={};try{config=JSON.parse(event['报名页配置']||'{}');}catch{/* The caller only opens configured registry projects. */}
 const type=config.special?.type,component=type==='component-donation';let selected=new Set(),batch=false,historyOnly=false,busy=false,disposed=false,sub=null,activeTask='records';const state={};
 // Closing registration is the archive step: it keeps every record and the workbook stays downloadable.
 const open=registryOpenStatus(event['状态']);
 node.append(h('header',{class:'registry-workspace-head'},
  h('div',{class:'registry-workspace-head__identity'},h('span',{class:'registry-workspace-head__kind',text:'长期登记项目'}),h('h2',{text:event['活动名称']||'登记项目'}),h('p',{text:[event['活动地区'],event['地点']].filter(Boolean).join(' · ')})),
  h('div',{class:'registry-workspace-head__state'},badge(open?'登记开放':'已归档',{tone:open?'success':'neutral'}))),toolbar,body);
 const stageButton=(id,label,iconName)=>{
  const control=button({label,variant:'secondary',iconName,onClick:()=>{void switchTab(id);}});
  control.setAttribute('aria-pressed',String(activeTask===id));control.dataset.task=id;return control;
 };
 const recordsTab=stageButton('records','登记记录','inbox');
 const checkinsTab=component?null:stageButton('checkins','历史签到与初审','camera');
 const hoursTab=stageButton('hours','终审与导出','check');
 const effectiveTask=id=>id==='checkins'&&component?'hours':id;
 const setActiveTask=id=>{const selected=effectiveTask(id);activeTask=id;for(const control of [recordsTab,checkinsTab,hoursTab])if(control)control.setAttribute('aria-pressed',String(control.dataset.task===selected));};
 const switchTab=async task=>{
  if(busy||sub?.isSaving?.()||sub?.hasUnsaved?.()&&!await confirmAction({title:'放弃未保存的修改？',confirmLabel:'放弃修改'}))return;
  sub?.dispose?.();sub=null;
  setActiveTask(task);
  if(task==='records'){await renderRecords();return;}
  // Approved registry hours stay visible after a refresh; the default "todo"
  // filter of ordinary activities would make them look like they disappeared.
  if(task==='hours')sub=hoursWorkspace({event,actor,superAdmin,state:state.hours||={filter:'all'},onSaved:onChanged});
  else if(type==='component-donation')sub=hoursWorkspace({event,actor,superAdmin,state:state.hours||={filter:'all'},onSaved:onChanged});
  else sub=serviceWorkspace({event,events:data.events,registrations:data.registrations,ledger:data.ledger,kind:'checkins',actor,superAdmin,state:state.checkins||=({}),onSaved:onChanged});
  body.replaceChildren(sub.node||sub);
 };
 function reasonDialog(title,action,preset='',hint=''){
  const reason=field({label:'处理说明',multiline:true,required:true,maxlength:400,value:preset});let drawer,saving=false;
  const commit=button({label:'确认',variant:'primary',onClick:async()=>{if(saving||!reason.control.reportValidity()||!reason.control.value.trim())return;saving=true;busy=true;commit.disabled=true;try{await action(reason.control.value.trim());saving=false;await drawer.close();await onChanged();}catch(error){reportError(error,'操作结果需核对，请刷新查看');}finally{saving=false;busy=false;commit.disabled=false;}}});
  drawer=openDrawer({title,body:hint?h('div',{class:'stack-3'},notice(hint,{tone:'neutral'}),reason):reason,footer:[button({label:'取消',onClick:()=>drawer.close()}),commit]});drawer.setCloseGuard(()=>!saving);
 }
 const information=button({label:'查看活动信息',variant:'ghost',iconName:'eye',onClick:()=>openDrawer({title:'活动信息',body:definitionList([['名称',event['活动名称']],['类别','排班专项'],['活动时间','长期，直至管理员手动结束'],['地点',event['地点']],['说明',event['通知草稿']]])})});
 const editInformation=superAdmin?button({label:'修改活动信息',variant:'ghost',iconName:'edit',onClick:()=>editAdminActivityInformation(event,onChanged)}):null;
 const endRegistry=open?button({label:'归档项目',variant:'ghost',iconName:'lock',onClick:()=>reasonDialog('归档本项目登记？',reason=>request(root+'/registry-end',{method:'POST',body:{reason}}),'','归档后停止接受新的登记，已有登记记录、时长与导出的 Excel 全部保留，可随时查看和下载。')}):null;
 // Shared append filters conditional controls; native Element.append would render missing actions as "null".
 append(toolbar,[recordsTab,checkinsTab,hoursTab,h('span',{class:'registry-stage-nav__spacer'}),information,editInformation,endRegistry]);
 async function renderRecords(){
  body.replaceChildren(notice('正在读取登记记录…',{tone:'neutral'}));const loaded=await request(root+'/registry',{fresh:true});if(disposed)return;
  const rows=loaded.rows,search=searchField({label:'搜索登记记录',placeholder:'姓名、学号、日期或岗位',onSearch:()=>render()}),table=h('div',{class:'activity-registration-table registry-table'}),tools=h('div',{class:'registry-records-tools'});
  const people=new Set(rows.map(r=>r.studentId)).size,pending=rows.filter(r=>r.registry?.state==='pending').length,history=rows.filter(r=>!r.registry).length;
  const summary=h('div',{class:'registry-workspace-summary','aria-label':'登记记录概览'},
   h('div',{class:'registry-workspace-summary__item'},h('span',{text:'登记人数'}),h('strong',{text:`${people} 人`})),
   h('div',{class:'registry-workspace-summary__item'},h('span',{text:'登记记录'}),h('strong',{text:`${rows.length} 条`})),
   h('div',{class:'registry-workspace-summary__item'},h('span',{text:'待核验'}),h('strong',{text:`${pending} 条`})),
   ...(history?[h('div',{class:'registry-workspace-summary__item'},h('span',{text:'历史记录'}),h('strong',{text:`${history} 条`}))]:[]));
  const targets=()=>rows.filter(r=>selected.has(r._id)&&r.registry?.state==='pending');
  // Single-row path reuses the same decision endpoint, so the revision guard and audit trail stay identical.
  const decideRow=(row,decision)=>reasonDialog(`${decision==='verify'?'核验':'退回'} ${row.name} 的登记（${row.date}）`,reason=>request(root+'/registry-decisions',{method:'POST',body:{items:[{id:row._id,revision:row.registry?.revision}],decision,reason}}),decision==='verify'?(row.registry?.photoId?(component?'献血证与登记信息一致，核验通过':'服务登记与签到凭证一致，核验通过'):'历史仅日期记录，确认服务已完成'):'');
  const verify=button({label:'核验通过所选',variant:'primary',iconName:'check',onClick:()=>reasonDialog(component?'核验献血证并提交时长初审':'确认所选服务登记',reason=>request(root+'/registry-decisions',{method:'POST',body:{items:targets().map(r=>({id:r._id,revision:r.registry.revision})),decision:'verify',reason}}))}),sendBack=button({label:'退回所选',iconName:'chevronLeft',onClick:()=>reasonDialog('退回所选登记',reason=>request(root+'/registry-decisions',{method:'POST',body:{items:targets().map(r=>({id:r._id,revision:r.registry.revision})),decision:'return',reason}}))});
  function render(){
   const term=search.input.value.trim(),matches=row=>[row.name,row.studentId,row.date,row.position,row.registry?.location].join(' ').includes(term),visible=rows.filter(row=>matches(row)&&(!historyOnly||!row.registry));verify.hidden=sendBack.hidden=!batch;verify.disabled=sendBack.disabled=busy||!targets().length;
   table.replaceChildren(h('table',{class:'table'},h('thead',{},h('tr',{},...(batch?['选择']:[]).concat(['服务日期',...(!component?['服务时间','岗位']:[]),'姓名','学号','部门','邮箱','校区'],component?['献血量']:[],['状态','操作']).map(text=>h('th',{text})))),h('tbody',{},...visible.map(row=>{
    const actions=row.registry?.state==='pending'?[button({label:'核验',size:'sm',variant:'primary',disabled:busy,onClick:()=>decideRow(row,'verify')}),button({label:'退回',size:'sm',disabled:busy,onClick:()=>decideRow(row,'return')})]:[];
    if(row.registry?.photoId)actions.push(button({label:'查看凭证',size:'sm',onClick:()=>openDrawer({title:row.name+' · 登记凭证',body:h('img',{class:'attendance-photo',src:`/api/volunteer/workflow/registrations/${encodeURIComponent(row._id)}/registry-certificate`,alt:'登记凭证'})})}));
    return h('tr',{},...(batch?[h('td',{},h('input',{type:'checkbox',disabled:row.registry?.state!=='pending',checked:selected.has(row._id),'aria-label':'选择 '+row.name,on:{change:e=>{if(e.target.checked)selected.add(row._id);else selected.delete(row._id);render();}}}))]:[]),...[row.date,...(!component?[row.registry?.start?row.registry.start+'–'+row.registry.end:row.time||'—',row.registry?.location||row.position||'—']:[]),row.name,row.studentId,row.department,row.email,row.campus,...(component?[row.registry?.quantity]:[]),row.registry?.state==='verified'?'已核验':row.registry?.state==='returned'?'已退回':row.registry?'待核验':'历史记录'].map(text=>h('td',{text})),h('td',{},h('div',{class:'row-1 row-wrap'},...actions)));
   })),!visible.length?h('tbody',{},h('tr',{},h('td',{colspan:(batch?1:0)+(component?9:10),class:'registry-empty',text:historyOnly?'暂无历史记录':'暂无登记记录'}))):null));
  }
  const batchButton=button({label:batch?'退出批量操作':'批量操作',variant:'secondary',iconName:'list',onClick:async()=>{batch=!batch;selected.clear();await renderRecords();}});
  const selectPending=button({label:'全选当前待核验',variant:'secondary',iconName:'check',onClick:()=>{for(const row of rows.filter(r=>r.registry?.state==='pending'&&[r.name,r.studentId,r.date,r.position,r.registry?.location].join(' ').includes(search.input.value.trim())))selected.add(row._id);render();}});
  const exportButton=button({label:'导出当前项目',variant:'secondary',iconName:'download',onClick:()=>downloadFile(root+'/registry-export.xlsx',event['活动名称']+'登记记录.xlsx').catch(error=>reportError(error,'导出失败'))});
  // Rows without registry metadata come from the check-in era; they are already booked into hours and need no review.
  const historyToggle=history?h('label',{class:'row-2'},h('input',{type:'checkbox',checked:historyOnly,on:{change:event=>{historyOnly=event.target.checked;render();}}}),h('span',{text:`只看历史记录（${history}）`})):null;
  tools.append(h('div',{class:'registry-records-tools__primary'},search,historyToggle,batchButton,exportButton),h('div',{class:'registry-records-tools__decisions'},...(batch?[selectPending,verify,sendBack]:[])));
  const note=component?notice(history?`其中 ${history} 条为此前基于签到的历史记录，时长已入账，标记为「历史记录」，无需再核验；凭证核验通过仅生成待终审的时长记录。`:'凭证核验通过仅生成待终审的时长记录，不会自动入账。',{tone:'neutral'}):notice('凭证核验通过后生成待终审时长；旧的仅日期记录仍可通过历史签到与初审处理。',{tone:'neutral'});
  body.replaceChildren(...(open?[]:[notice('本项目已归档：登记记录、时长与 Excel 导出长期保留，可随时下载。',{tone:'neutral'})]),summary,tools,note,table);render();
 }
 void renderRecords().catch(error=>{if(!disposed)body.replaceChildren(notice(error.message||'登记记录读取失败',{tone:'warning'}));});
 return {node,dispose:()=>{disposed=true;sub?.dispose?.();},isSaving:()=>busy||sub?.isSaving?.(),hasUnsaved:()=>sub?.hasUnsaved?.()||false};
}
