import {h} from '../../core/dom.js';
import {requestBlob} from '../../core/api.js';
import {button,field,definitionList,notice,statusIndicator} from '../../ui/primitives.js';
import {openModal,confirmAction} from '../../ui/overlay.js';
import {notify,reportError} from '../../core/toast.js';
import {FINAL_HOURS_COLUMNS,FINAL_HOURS_INSTRUCTIONS} from '../../shared/activity-final-hours.js';
import {activityInformationPreview} from './activity-information-preview.js';
import {hoursBatchReview} from './activity-hours-batch.js';
import {manualHoursDialog} from './manual-hours-dialog.js';
const valid=row=>row.decision==='pass'&&row.serviceHours+row.trainingHours+row.travelHours>0;
export function activityFinalHoursWorkspace({adminEditInformation,initial,load,save,addParticipant,exportFile,downloadUrl,retryMail,loadInformation,actionsNode,openPosting=null,postingAction=null,confirmSupplement=null,searchPeople=null,onChanged=()=>{}}){
 let state=initial,busy=false,disposed=false,dirty=false,editing=null,previewDialog=null,previewToken=null;
 const content=h('div',{class:'activity-registration-content'}),toolbar=h('div',{class:'activity-draft-toolbar'});
 const ended=()=>state.status==='exported';
 const batch=hoursBatchReview({title:'批量时长终审',description:'只修改所选记录的终审结果，保留各人的实际时长、地点与工作明细。完成后请预览并导出最终表。',getToken:()=>state.token,itemOf:row=>({id:row.id}),save,onSaved:fresh,onSaving:value=>{busy=value;if(!disposed)render();}});
 async function fresh(){const next=await load();if(disposed)return;state=next;render();onChanged(next);return next;}
 function table(rows,controls=false,instructions=false){
  const body=h('tbody');
  const columnClass=key=>`activity-final-hours-col-${key}`;
  for(const [index,row] of rows.entries()){
   const count=row.memberIds?.length||1;
   const person=controls?h('div',{class:'activity-hours-person'},
    batch.selection(row),h('div',{class:'activity-hours-person__identity'},h('span',{class:'activity-hours-person__name',text:row.name,title:row.name}),
     count>1?h('span',{class:'activity-hours-person__count t-caption',title:'请逐场核对签到和时长',text:`${count} 场`}):null)):null;
   const cells=FINAL_HOURS_COLUMNS.map(([key])=>key==='name'&&controls
    ?h('td',{class:columnClass(key)},person)
    :h('td',{class:columnClass(key),text:key==='index'?String(index+1):String(row[key]??'')}));
   if(controls){
    const pending=row.manual&&row.manualApproval==='pending';
    const approved=row.decision==='pass';
    const review=h('div',{class:'activity-final-hours-review'},
     h('div',{class:'activity-final-hours-review__status'},
      statusIndicator(approved?'通过':'未通过',{tone:approved?'success':'error'}),
      row.manual?h('span',{class:'activity-final-hours-review__flag',text:pending?'补录 · 待确认':'补录'}):null),
     h('div',{class:'activity-final-hours-review__actions'},
      state.canEdit?button({label:'修改明细',size:'sm',onClick:()=>editRow(row)}):null,
      state.canEdit&&pending&&confirmSupplement?button({label:'确认补录',size:'sm',variant:'primary',onClick:()=>confirmRow(row)}):null));
    cells.push(h('td',{class:'activity-final-hours-col-review'},review));
   }
   body.append(h('tr',{},...cells));
  }
  if(!rows.length)body.append(h('tr',{},h('td',{colspan:controls?12:11,text:'暂无符合条件的时长'})));
  const compact={index:'序号',trainingHours:'培训时长/小时',travelHours:'交通时长/小时',serviceHours:'服务时长/小时'};
  const widths=controls?[64,160,150,160,190,220,104,104,104,190,120,220]
   :instructions?[64,160,150,160,200,230,170,170,170,200,120]
   :[64,160,150,160,200,230,110,110,110,200,120];
  const columns=[...FINAL_HOURS_COLUMNS.map(([key])=>key),...(controls?['review']:[])];
  const tableWidth=`${widths.reduce((sum,width)=>sum+width,0)}px`;
  const headings=FINAL_HOURS_COLUMNS.map(([key,text])=>{
   const label=instructions&&key!=='index'?text:compact[key]||text;
   return h('th',{class:columnClass(key),scope:'col',title:text,text:label});
  });
  return h('div',{class:'activity-registration-table activity-final-hours-table'},h('table',{vars:{'--final-hours-table-width':tableWidth}},h('caption',{text:'分工时长表'}),h('colgroup',{},...widths.map((width,index)=>h('col',{class:columnClass(columns[index]),width:String(width)}))),h('thead',{},h('tr',{},...headings,...(controls?[h('th',{class:'activity-final-hours-col-review',scope:'col',text:'审核'})]:[])),instructions?h('tr',{class:'activity-final-hours-instructions'},...FINAL_HOURS_INSTRUCTIONS.map((text,index)=>h('td',{class:columnClass(FINAL_HOURS_COLUMNS[index][0]),text})),...(controls?[h('td',{class:'activity-final-hours-col-review'})]:[])):null),body));
 }
 function preview(){
  const rows=state.rows.filter(valid),rejected=state.rows.filter(row=>row.decision!=='pass');
  const body=h('div',{class:'stack-3 activity-final-hours-full-preview'},table(rows,false,true),rejected.length?h('details',{},h('summary',{text:`未通过记录 ${rejected.length} 人`}),...rejected.map(row=>h('p',{text:`${row.name} · ${row.studentId} · ${row.reason||'未通过'}`}))):null);
  const dialog=openModal({title:'完整分工时长表',width:1600,body,footer:[exportButton],onClose:()=>{previewDialog=null;previewToken=null;}});
  previewDialog=dialog;previewToken=state.token;exportButton.disabled=busy||!state.canEdit;dialog.setCloseGuard(()=>disposed||!busy);
  if(!state.canEdit)body.prepend(notice('当前为预览模式，待对应地区和分管类别的终审人或超管完成终审归档后，即可下载最终时长表。',{tone:'info'}));
  dialog.surface.classList.add('activity-final-hours-modal');
 }
 async function editRow(row){
  if(busy||!state.canEdit||ended())return;
  const fields={};for(const [key,label]of [['serviceHours','服务时长'],['trainingHours','培训时长（整数）'],['travelHours','交通时长'],['location','具体工作地点'],['dates','正式工作日期'],['work','工作内容'],['remark','备注'],['reason','未通过原因']])fields[key]=field({label,value:String(row[key]??''),...(key.endsWith('Hours')?{type:'number',min:0,max:100000,step:key==='trainingHours'?'1':'any'}:{multiline:true,maxlength:1000})});
  fields.decision=field({label:'审核结果',value:row.decision,options:[{value:'pass',label:'通过'},{value:'fail',label:'未通过'}]});
  const check=h('input',{type:'checkbox',checked:row.evidenceChecked,'aria-label':'已核对有效签到依据'}),feedback=h('div',{role:'status'});let dialog,saving=false,uncertain=false;
  const values=()=>({id:row.id,...Object.fromEntries(Object.entries(fields).map(([key,field])=>[key,field.control.value])),evidenceChecked:check.checked});
  const lock=()=>{for(const field of Object.values(fields))field.control.disabled=saving;check.disabled=saving;confirm.disabled=saving||uncertain;reconcile.hidden=!uncertain;reconcile.disabled=saving;};
  const reconcile=button({label:'核对最新版本',onClick:async()=>{if(saving)return;saving=true;lock();try{await fresh();uncertain=false;feedback.replaceChildren(notice('已载入最新版本，请核对填写内容后保存',{tone:'neutral'}));}catch(error){reportError(error,'时长表仍待核对');}finally{saving=false;lock();}}});
  const confirm=button({label:'保存明细',variant:'primary',onClick:async()=>{
   if(saving||uncertain)return;saving=true;busy=true;lock();
   try{await save({token:state.token,items:[values()]});await fresh();dirty=false;saving=false;await dialog.close();notify.success('明细已保存');}
   catch(error){uncertain=![400,403].includes(error.status);reportError(error,'请核对保存结果后重试');feedback.replaceChildren(notice('填写内容已保留',{tone:'warning'}));}
   finally{saving=false;busy=false;lock();if(!disposed)render();}
  }});
  const form=h('div',{class:'stack-3'},definitionList([['姓名',row.name],['学号',row.studentId],['院系',row.department],...(row.memberIds||[]).length>1?[['参与记录',`${row.memberIds.length} 个场次已合并 · 时长按合计填写`]]:[]]),feedback,h('div',{class:'activity-draft-grid'},...Object.values(fields)),h('label',{},check,' 已核对有效签到依据'));
  form.addEventListener('input',()=>{dirty=true;});form.addEventListener('change',()=>{dirty=true;});
  dialog=openModal({title:'修改时长明细',width:1000,body:form,footer:[button({label:'取消',onClick:()=>dialog.close()}),reconcile,confirm],onClose:()=>{dirty=false;editing=null;}});editing=dialog;
  dialog.setCloseGuard(async()=>disposed||!saving&&(!dirty||await confirmAction({title:'放弃未保存的时长修改？',confirmLabel:'放弃修改'})));lock();
 }
 async function confirmRow(row){
  if(busy||!state.canEdit||!confirmSupplement)return;
  if(!await confirmAction({title:'确认这条补录？',description:`${row.name} · ${row.studentId} · 服务 ${row.serviceHours} 小时`,confirmLabel:'确认补录'}))return;
  busy=true;render();
  try{await confirmSupplement({rowId:row.id});await fresh();notify.success('补录已确认，可计入导出');}
  catch(error){reportError(error,'补录确认失败');}
  finally{busy=false;if(!disposed)render();}
 }
 const view=button({label:'活动信息查看',onClick:async()=>{try{const data=await loadInformation();if(!disposed)openModal({title:'活动信息',width:1100,body:activityInformationPreview(data),footer:[]});}catch(error){reportError(error,'活动信息加载失败');}}});
 const infoEdit=button({label:'活动信息修改',disabled:!adminEditInformation,onClick:()=>adminEditInformation?.()});
 const previewButton=button({label:'预览并导出',onClick:preview});
 async function loadLatest(){const next=await load({fresh:true});if(disposed)return null;state=next;render();return next;}
 const addPerson=button({label:'手动添加人员',onClick:async()=>{
  if(busy||!state.canEdit||ended()||!addParticipant)return;
  busy=true;render();
  try{
   const latest=await loadLatest();if(!latest||!latest.canEdit||ended())return;
   editing=manualHoursDialog({key:downloadUrl,positions:state.positions||[],token:state.token,resume:state.pendingRequests?.[0],integerTraining:true,submit:addParticipant,loadLatest,searchPeople,onSaving:value=>{busy=value;if(!disposed)render();},onSaved:fresh,onClosed:()=>{editing=null;}});
  }catch(error){if(!disposed)reportError(error,'最新时长表读取失败，请重试；补录草稿仍保留');}
  finally{busy=false;if(!disposed)render();}
 }});
 async function download(){
  const {blob,disposition}=await requestBlob(downloadUrl,{method:'GET'});
  let filename='分工时长表.xlsx';const encoded=disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if(encoded)try{filename=decodeURIComponent(encoded[1]);}catch{/* Keep a readable fallback for malformed headers. */}
  const url=URL.createObjectURL(blob),link=h('a',{href:url,download:filename});document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000);
 }
 const exportButton=button({label:'导出',variant:'primary',onClick:async()=>{
  if(busy||!state.canEdit||ended()||previewToken!==state.token||!await confirmAction({title:'导出最终表并结束活动？',description:'导出后锁定最终表，并向负责人发送附件及录入提醒。',confirmLabel:'导出并结束'}))return;
  busy=true;render();try{await exportFile({token:state.token});state=await load();if(ended()){try{await download();}catch(error){reportError(error,'最终表已归档，下载失败请重试');}busy=false;await previewDialog?.close();}render();onChanged(state);notify.success('最终表已归档，可在已结束页面下载');}
  catch(error){reportError(error,'导出结果请刷新核对');try{await fresh();}catch{/* The download remains available after a successful authoritative refresh. */}}
  finally{busy=false;if(!disposed)render();}
 }});
 const downloadButton=button({label:'下载时长表',href:downloadUrl,variant:'primary'});downloadButton.dataset.native='true';
 downloadButton.addEventListener('click',async event=>{event.preventDefault();if(busy)return;busy=true;try{await download();}catch(error){reportError(error,'下载失败，请重试');}finally{busy=false;}});
 const retry=button({label:'重试负责人邮件',onClick:async()=>{if(busy)return;busy=true;render();try{await retryMail();await fresh();}catch(error){reportError(error,'邮件结果请刷新核对');}finally{busy=false;if(!disposed)render();}}});
 const postingSelection=new Set();
 let postingReason='';
 function postingPanel(){
  if(!postingAction)return null;
  const pending=(state.hoursProgress||[]).filter(row=>row.needsPostingReview&&row.sourceKey);
  if(!pending.length)return null;
  const pendingKeys=new Set(pending.map(row=>row.sourceKey));
  for(const key of postingSelection)if(!pendingKeys.has(key))postingSelection.delete(key);
  const reason=field({label:'入账说明',multiline:true,rows:2,maxlength:300,value:postingReason,placeholder:'简述核对结果'});
  reason.control.addEventListener('input',()=>{postingReason=reason.control.value;reason.setError(null);});
  const submitSelected=button({label:'确认选中',variant:'primary',size:'sm',onClick:()=>submit([...postingSelection],'admit')});
  function updateSelection(){
   submitSelected.textContent=postingSelection.size?`确认选中（${postingSelection.size}）`:'确认选中';
   submitSelected.disabled=busy||!postingSelection.size;
  }
  async function submit(keys,action){
   if(busy||!keys.length)return;
   const text=postingReason.trim();
   if(action==='admit'&&(text.length<5||text.length>300)){
    reason.setError('请填写 5–300 字的入账说明');
    reason.control.focus();
    return;
   }
   busy=true;render();
   try{
    const payload=await postingAction({action,keys,reason:text});
    if(action==='skip')notify.success('已标记原表已录入');
    else{
     const {posted,total,message}=payload.result;
     if(posted===total)notify.success(`已入账 ${posted} 条`);
     else notify.warning(`已入账 ${posted}/${total} 条`,message);
    }
    await fresh();
   }catch(error){reportError(error,'处理入账失败');}
   finally{busy=false;if(!disposed)render();}
  }
  updateSelection();
  const list=h('div',{class:'stack-2'},...pending.map(row=>{
   const hours=row.hours?.serviceHours;
   const detail=[row.name,row.studentId,row.date,row.slot,hours==null?'':`服务 ${hours} 小时`].filter(Boolean).join(' · ');
   return h('div',{class:'row-between row-wrap activity-hours-posting__row'},
    h('label',{class:'row-2'},
     h('input',{type:'checkbox',disabled:busy,checked:postingSelection.has(row.sourceKey),on:{change:event=>{
      if(event.target.checked)postingSelection.add(row.sourceKey);
      else postingSelection.delete(row.sourceKey);
      updateSelection();
     }}}),
     h('span',{class:'t-caption',text:detail})),
    button({label:'标记已录入',size:'sm',variant:'ghost',disabled:busy,onClick:async()=>{
     if(await confirmAction({title:'标记为原表已录入？',description:detail,confirmLabel:'标记已录入'}))await submit([row.sourceKey],'skip');
    }}));
  }));
  return h('section',{class:'stack-3 activity-hours-posting'},
   h('h3',{class:'activity-section-title',text:`待核对 ${pending.length} 条`}),
   h('p',{class:'t-caption',text:'原汇总表已有同名活动。新增班次请选择后确认，已计入原表的班次请标记已录入。'}),
   list,reason,h('div',{class:'row-2'},submitSelected));
 }

 function render(){
  addPerson.disabled=busy||!state.canEdit||!addParticipant||!state.positions?.length;addPerson.hidden=ended();
  previewButton.textContent=state.canEdit?'预览并导出':'预览时长表';
  toolbar.replaceChildren(view,infoEdit,...(ended()?[downloadButton]:[addPerson,previewButton]),actionsNode);
  exportButton.disabled=busy||!state.canEdit;retry.disabled=busy;
  content.replaceChildren(h('div',{class:'row-between'},h('strong',{text:ended()?'最终时长表':'时长审核'}),h('span',{class:'t-caption',text:`共 ${state.rows.length} 人 · 通过 ${state.rows.filter(valid).length} 人`})));
  const merged=state.rows.filter(row=>(row.memberIds||[]).length>1).length;
  if(merged&&!ended())content.append(h('p',{class:'t-caption',text:`有 ${merged} 人参加了多个场次，请核对每个场次的签到和时长后再确认合计。`}));
  // 整体摘要漂移但逐人证据一致时照常放行（例如提交后改了项目介绍并重新审批），
  // 但必须让人知道「这不是提交时那一版」，否则等于把差异藏起来。
  if(state.sourceDrift&&!ended())content.append(notice('时长初审提交后活动信息有改动；已逐人核对，参与与签到依据未变，本次按当前数据继续审核。',{tone:'info'}));
  if(ended())content.append(notice(({sent:'最终表附件及录入提醒已发送给负责人。',pending:'负责人邮件等待发送，最终表可直接下载。',failed:'负责人邮件暂未发送成功，最终表可直接下载。',unknown:'负责人邮件发送结果待核对，最终表可直接下载。'})[state.mailStatus]||'最终表已归档。',{tone:state.mailStatus==='sent'?'success':'warning'}));
  if(ended()&&['pending','failed'].includes(state.mailStatus))content.append(retry);
  const pendingPosting=ended()?postingPanel():null;
  if(pendingPosting)content.append(pendingPosting);
  if(ended()&&state.hoursProgress?.length){
   const rows=state.hoursProgress.filter(row=>row.hours);
   const posted=rows.filter(row=>row.summarySynced).length;
   const failed=rows.filter(row=>row.code==='summary_failed');
   const pending=state.hoursProgress.length-posted;
   const toneOf=row=>row.code==='summary_failed'||row.code==='conflict'?'warning':row.summarySynced?'success':'info';
   const progressRow=row=>h('li',{class:'activity-hours-progress__row',data:{tone:toneOf(row)},attrs:{'aria-label':`${row.name} · ${row.studentId} · ${row.label}${row.reason?` · ${row.reason}`:''}`}},
    h('span',{class:'activity-hours-progress__person'},
     h('strong',{text:row.name||'未填写姓名'}),h('span',{class:'activity-hours-progress__student',text:row.studentId||'—'})),
    h('span',{class:'activity-hours-progress__state',text:row.label||'待核对'}),
    row.reason?h('span',{class:'activity-hours-progress__reason',title:row.reason,text:row.reason}):null);
   const summary=h('div',{class:'activity-hours-progress'},
    h('div',{class:'activity-hours-progress__head'},
     h('div',{class:'activity-hours-progress__title'},
      h('strong',{text:'时长入账进度'}),
      h('span',{class:'t-caption',text:`时长已入账 ${posted}/${rows.length} 条 · ${pending} 条待处理`})),
     h('span',{class:'activity-hours-progress__count',text:`${posted}/${state.hoursProgress.length}`})),
    h('div',{class:'activity-hours-progress__bar',role:'progressbar',aria:{label:'时长入账进度',valuemin:'0',valuemax:String(state.hoursProgress.length),valuenow:String(posted)}},
     h('span',{vars:{'--activity-hours-progress':`${state.hoursProgress.length?posted/state.hoursProgress.length*100:0}%`}})),
    h('details',{class:'activity-hours-progress__details'},
     h('summary',{class:'activity-hours-progress__toggle'},
      h('span',{text:'查看人员入账进度'}),
      h('span',{class:'activity-hours-progress__chevron','aria-hidden':'true'})),
     h('div',{class:'activity-hours-progress__body'},
      h('ul',{class:'activity-hours-progress__list'},...state.hoursProgress.map(progressRow)))));
   const block=h('div',{class:'stack-2'},summary);
   if(failed.some(row=>!row.needsPostingReview)&&openPosting)block.append(button({label:'核对并确认入账',variant:'secondary',size:'sm',onClick:()=>openPosting()}));
   content.append(block);
  }
  if(state.pendingManual)content.append(notice('存在未完成的人员补录，请重新打开“手动添加人员”核对完成后再导出。',{tone:'warning'}));
  // 未确认的补录会挡住导出：提前在页面上说清是哪几个人，不要等点了导出才报错。
  const unconfirmed=state.rows.filter(row=>row.manual&&row.manualApproval==='pending');
  if(unconfirmed.length)content.append(notice(`有 ${unconfirmed.length} 条人员补录待确认（${unconfirmed.slice(0,3).map(row=>row.name).join('、')}${unconfirmed.length>3?'等':''}），确认后才能导出。`,{tone:'warning'}));
  batch.update(state.rows,state.canEdit===true&&!ended()&&!busy);
  if(!ended())content.append(batch.node);
  content.append(table(ended()?state.rows.filter(valid):state.rows,!ended()));
 }
 const node=h('div',{class:'activity-registration-workspace activity-final-hours-workspace'},toolbar,content);render();
 return {node,hasUnsaved:()=>dirty||batch.hasUnsaved(),isSaving:()=>busy||batch.isSaving(),dispose:()=>{disposed=true;dirty=false;batch.dispose();void editing?.close();void previewDialog?.close();}};
}
