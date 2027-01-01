import {leaveReviewActions,leaveStatus,canReviewLeave,batchLeaveButton} from './activity-leave-review.js';
import {h} from '../../core/dom.js';
import {rosterColumns} from '../roster-columns.js';
import {button,field,definitionList,notice} from '../../ui/primitives.js';
import {openModal,confirmAction} from '../../ui/overlay.js';
import {reportError} from '../../core/toast.js';
import {runningPositions,runningParticipants,runningHours,runningHourDefaults,runningPresetHours,positionOptionLabel} from '../../shared/activity-running.js';
import {activityInformationPreview} from './activity-information-preview.js';
import {runningReviewEditor} from './activity-running-editor.js';
import {hoursBatchReview} from './activity-hours-batch.js';
import {positionLeaveSummary} from '../../shared/activity-leave-attention.js';
import {leaveAttention,markPositionLeave} from './activity-leave-attention.js';
import {manualHoursDialog} from './manual-hours-dialog.js';
import {registrationDownloadButton} from './registration-download.js';

/** Running roster and independent director review; final presidium approval is a later phase. */
export function activityRunningWorkspace({adminEditInformation,event,data,reviewState={entries:[],canRecord:false},actionsNode,reload,loadInformation,editInformation,loadAttendance,loadReview,decideLeave,saveReview,importFile,previewReview,submitReview,templateUrl='',reopen,reopenReview,addSupplement=null,loadSupplements=null,searchPeople=null,revokeSupplement=null,onChanged=()=>{}}){
 let snapshot=data,state=reviewState,active='',busy=false,disposed=false,liveEditor=null;
 const todo=h('aside',{class:'activity-pending-tasks',role:'region','aria-label':'待办事项','aria-live':'polite',hidden:true});
 const blocked=h('div',{class:'stack-2'});
 const leaves=h('section',{class:'stack-3'}),body=h('tbody'),tabs=h('div',{class:'activity-registration-positions',role:'tablist','aria-label':'活动岗位'}),summary=h('span',{class:'t-caption',role:'status'});
 // 补录人员不进初审名单，单独列区展示，避免负责人补完看不到结果。
 const supplementBox=h('section',{class:'stack-2'});
 const leaveFields=['姓名','学号','部门','请假状态','请假原因','操作'];
 const leaveColumns=rosterColumns({columns:leaveFields,key:'running-leave-'+event._id,defaultHidden:['部门']});
 const leaveBody=h('tbody');
 const leaveTable=h('table',{},h('thead',{},h('tr',{},...leaveFields.map(name=>leaveColumns.cell(name,h('th',{scope:'col',text:name}))))),leaveBody);
 leaves.append(
  h('div',{class:'row-between row-wrap'},h('h3',{text:'待办事项 · 请假待审批'}),leaveColumns.control),
  h('div',{class:'activity-registration-table'},leaveTable),
 );
 const batch=hoursBatchReview({title:'批量负责人初审',description:'按各人的现有或岗位预设时长保存初审结果；纸质签到可由负责人确认。保存后仍需预览完整时长表并提交主席团终审。',getToken:()=>state.token,itemOf:row=>row.item,save:saveReview,onSaved:fresh,onSaving:value=>{busy=value;if(!disposed)render();}});
 const filter=field({label:'初审状态',options:[{value:'',label:'全部状态'},{value:'待初审',label:'待初审'},{value:'初审通过',label:'初审通过'},{value:'初审不通过',label:'初审不通过'}],onInput:render});
 const attention=leaveAttention({onOpen:id=>{if(busy||!id)return;active=id;render();leaves.tabIndex=-1;leaves.focus({preventScroll:true});leaves.scrollIntoView({block:'nearest'});}});
 async function fresh(){const [next,nextReview]=await Promise.all([reload(),loadReview?loadReview():Promise.resolve(state)]);if(disposed)return;state=nextReview;snapshot=next;render();onChanged(next);return state;}
 const participantKey=(name,studentId)=>name&&studentId?JSON.stringify([name,studentId]):null;
 function editorRows(){
  const jobs=runningPositions(snapshot);
  const rows=jobs.flatMap(job=>runningParticipants(snapshot,job['活动ID'],state.entries).map(({registration,firstReview})=>{
   const preset=runningHourDefaults(job);
   return {name:registration['姓名'],studentId:registration['学号'],position:job['岗位']||job['活动名称'],
    date:registration['报名日期'],slot:registration['报名时段'],
    item:firstReview||{id:registration._id,serviceHours:preset.serviceHours??'',trainingHours:preset.trainingHours??'',travelHours:preset.travelHours??'',decision:'',reason:'',evidenceChecked:false}};
  }));
  const counts=new Map();
  for(const row of rows){
   const key=participantKey(row.name,row.studentId);
   if(key)counts.set(key,(counts.get(key)||0)+1);
  }
  return rows.map(row=>({...row,participationCount:counts.get(participantKey(row.name,row.studentId))||1}));
 }

 /** 时长列：初审值优先，其次台账，最后回落到岗位预设的服务/培训/交通时长。 */
 function hoursCell(row,entry,firstReview,ambiguous){
  if(firstReview)return {text:`服务 ${firstReview.serviceHours} · 培训 ${firstReview.trainingHours} · 交通 ${firstReview.travelHours}`};
  if(ambiguous)return {text:'记录待核对'};
  const recorded=runningHours(entry);
  if(recorded!=='—')return {text:recorded};
  const job=runningPositions(snapshot).find(item=>item['活动ID']===row['活动ID']);
  return {text:runningPresetHours(job?runningHourDefaults(job):{}),title:'岗位配置的预设时长，完成初审后以初审值为准'};
 }
 function openEditor(only,decision){if(!state.canRecord||busy||!saveReview)return;liveEditor=runningReviewEditor({rows:editorRows().filter(row=>!only||row.item.id===only).map(row=>decision===undefined?row:{...row,item:{...row.item,decision}}),token:state.token,importFile,preview:previewReview,submit:submitReview,save:saveReview,templateUrl,onSaved:fresh,onClosed:()=>{liveEditor=null;if(!disposed)render();},single:Boolean(only)});}
 async function attendance(row){
  try{const detail=await loadAttendance(row._id);if(disposed)return;
   const content=h('div',{class:'stack-3'},definitionList([['姓名',detail.name],['学号',detail.studentId],['提交时间',detail.submittedAt||'未提交'],['签到核验',detail.verified?`已核验 · ${detail.verified.at||''}`:'未核验']]));
   if(detail.hasPhoto)content.append(h('img',{src:`/api/volunteer/workflow/registrations/${encodeURIComponent(row._id)}/photo`,alt:'签到照片',class:'activity-running-evidence',on:{error:ev=>ev.target.replaceWith(notice('签到照片暂时无法加载，请稍后重试',{tone:'warning'}))}}));
   for(const warning of detail.warnings||[])content.append(notice(warning,{tone:'warning'}));
   for(const legacy of detail.legacy||[]){content.append(definitionList([['签到时间',legacy.time],['备注',legacy.note],['核对状态',legacy.status]]));for(const [index,url]of(legacy.photos||[]).entries())content.append(h('a',{class:'btn btn--secondary',href:url,target:'_blank',rel:'noopener noreferrer',text:`原表签到照片 ${index+1}`,data:{native:true}}));}
   openModal({title:'签到记录',body:content,width:900,footer:[]});
  }catch(error){reportError(error,'签到记录加载失败');}
 }
 function render(){
  const jobs=runningPositions(snapshot);if(!jobs.some(job=>job['活动ID']===active))active=jobs[0]?.['活动ID']||'';
  const leaveSummary=positionLeaveSummary(snapshot);attention.update(event.approvalAccess?.canManageRegistration===true&&canReviewLeave(event)?leaveSummary:new Map(),active,{disabled:busy});
  tabs.hidden=jobs.length<2&&![...leaveSummary.values()].some(value=>value.pending);tabs.replaceChildren(...jobs.map((job,index)=>{
   const tab=button({label:job['岗位']||job['活动名称'],onClick:()=>{active=job['活动ID'];render();}});
   tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(active===job['活动ID']));tab.tabIndex=active===job['活动ID']?0:-1;
   markPositionLeave(tab,leaveSummary.get(job['活动ID'])?.pending||0);
   tab.addEventListener('keydown',ev=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key))return;ev.preventDefault();const next=ev.key==='Home'?0:ev.key==='End'?jobs.length-1:(index+(ev.key==='ArrowRight'?1:-1)+jobs.length)%jobs.length;active=jobs[next]['活动ID'];render();tabs.children[next]?.focus();});return tab;
  }));
  const all=runningParticipants(snapshot,active,state.entries),rows=all.filter(row=>!filter.control.value||row.review===filter.control.value);
  const candidates=new Map(editorRows().map(row=>[row.item.id,{...row,id:row.item.id}]));
  batch.update(rows.map(row=>candidates.get(row.registration._id)).filter(Boolean),state.canRecord===true&&!busy&&Boolean(saveReview));
  const pending=state.canRecord?all.filter(row=>row.review==='待初审').length:0;todo.hidden=!pending;todo.textContent=pending?`待办事项：签到与时长待核对 ${pending} 人`:'';
  summary.textContent=`参与 ${all.length} 人 · 待初审 ${all.filter(row=>row.review==='待初审').length} 人`;
  const leaveRows=event.approvalAccess?.canManageRegistration===true&&canReviewLeave(event)?(leaveSummary.get(active)?.rows||[]).filter(row=>row['请假状态']==='待审批'):[];
  leaves.hidden=!leaveRows.length;
  const departments=new Map((snapshot.participants||[]).map(person=>[person.accountId,person.organizationDepartment]));
  leaveBody.replaceChildren(...leaveRows.map(row=>{
   const values=[row['姓名'],row['学号'],row['部门']||departments.get(row['账号ID'])||'—',leaveStatus(row),row['请假原因']];
   return h('tr',{},...values.map((text,index)=>leaveColumns.cell(leaveFields[index],h('td',{text}))),
    leaveColumns.cell('操作',h('td',{},leaveReviewActions(row,{enabled:!busy,decide:decideLeave,refresh:fresh}))));
  }));
  leaveColumns.apply(leaveTable);
  body.replaceChildren(...rows.map(({registration:row,entry,firstReview,review,ambiguous})=>{
   const evidence=h('div',{class:'activity-running-evidence-actions'});
   if(row['签到照片ID']||row['签到行ID'])evidence.append(button({label:'查看签到',variant:'ghost',size:'sm',onClick:()=>attendance(row)}));
   if(firstReview?.attendanceUrl)evidence.append(h('a',{href:firstReview.attendanceUrl,target:'_blank',rel:'noopener noreferrer',text:'签到链接',data:{native:true}}));
   if(!evidence.childNodes.length)evidence.append(h('span',{class:'t-caption',text:'未提供'}));
   if(state.canRecord)evidence.append(button({label:'补充签到',variant:'ghost',size:'sm',onClick:()=>openEditor(row._id)}));
   const select=h('select',{class:'input','aria-label':`${row['姓名']} 负责人初审`,disabled:busy||!state.canRecord,on:{change:ev=>openEditor(row._id,ev.target.value)}},...['','pass','fail'].map((value,index)=>h('option',{value,text:['待初审','审核通过','不通过'][index]})));select.value=firstReview?.decision||'';
   const hours=hoursCell(row,entry,firstReview,ambiguous);
   const count=candidates.get(row._id)?.participationCount||1;
   return h('tr',{},h('td',{},h('div',{class:'activity-hours-person'},batch.selection({id:row._id,name:row['姓名'],studentId:row['学号']}),h('span',{text:row['姓名']}),count>1?h('small',{class:'t-caption',text:`${count} 条参与记录`}):null)),h('td',{text:row['学号']}),h('td',{...hours}),h('td',{},evidence),h('td',{},select,firstReview?.reason?h('small',{class:'t-caption',text:firstReview.reason}):null));
  }));
  if(!rows.length)body.append(h('tr',{},h('td',{colspan:5,text:'暂无符合条件的参与记录'})));
  edit.disabled=busy||!adminEditInformation&&(!editInformation||snapshot.events.find(row=>row._id===event._id)?.approvalAccess?.canEditInformation!==true);
  // 灰按钮必须说明原因：活动已开始 / 已有时长记录 / 无发布权限在界面上原本完全一样。
  edit.title=edit.disabled?(!adminEditInformation?snapshot.events.find(row=>row._id===event._id)?.approvalAccess?.canEditReason||'当前账号或活动状态不允许修改活动信息':''):'';
  upload.disabled=busy||!state.canRecord||!saveReview;backToRegistration.disabled=busy||!reopen||state.status==='submitted'||state.entries?.length>0;
 reopenReviewButton.disabled=busy||!reopenReview||state.status!=='submitted';
 reopenReviewButton.title=state.status!=='submitted'?'当前没有已提交的时长初审':'把初审退回草稿，补充遗漏的班次或人员';
  // 初审控件禁用必须说明原因，否则「无初审权限」「项目状态不一致」「审批绑定缺失」
  // 三种失败在界面上完全一样，只剩一个点不动的下拉。
  const blockedReason=state.canRecord||state.status==='submitted'?'':state.canRecordReason||'当前账号或项目状态不允许进行时长初审';
  blocked.replaceChildren(...(blockedReason?[notice(blockedReason,{tone:'warning'})]:[]));blocked.hidden=!blockedReason;
  supplement.hidden=!addSupplement;
  supplement.disabled=busy||!state.canRecord||!addSupplement;
  supplement.title=state.status==='submitted'?'时长已提交主席团审核；如需补录请先「重新打开初审」':state.canRecord?'':'当前账号或项目状态不允许补录人员';
  // 补录单独成区：它不进初审名单，若和报名行混排会让「参与 N 人」对不上。
  // 分岗位活动按岗位分组：平铺成一张清单时看不出谁属于哪个岗位，
  // 补录时选错岗位也不会暴露出来。
  const supplements=state.supplements||[];
  const supplementGroups=new Map();
  for(const row of supplements){
   const key=row.positionLabel||row.position||'未标岗位';
   if(!supplementGroups.has(key))supplementGroups.set(key,[]);
   supplementGroups.get(key).push(row);
  }
  supplementBox.hidden=!supplements.length;
  supplementBox.replaceChildren(...(supplements.length?[
   h('h3',{class:'activity-section-title',text:`已补录 ${supplements.length} 条`}),
   h('p',{class:'t-caption',text:'补录人员不计入初审名单；主席团确认后才计入最终时长表。'}),
   ...[...supplementGroups].flatMap(([position,rows])=>[
    h('h4',{text:`${position} · ${rows.length} 条`}),
    ...rows.map(row=>h('div',{class:'row-between row-wrap'},
     h('span',{class:'t-caption',text:`${row.name} · ${row.studentId} · ${row.department||'院系未填'} · 服务 ${row.serviceHours??'—'} · 培训 ${row.trainingHours??'—'} · 交通 ${row.travelHours??'—'}`}),
     h('span',{class:'row-2'},
      h('span',{class:'t-caption',text:row.approval==='pending'?'待主席团确认':'已确认'}),
      row.canRevoke&&revokeSupplement?button({label:'撤回',size:'sm',variant:'ghost',onClick:async()=>{
       if(!await confirmAction({title:'撤回这条补录？',description:`${row.name} · ${row.studentId} · ${position} · 服务 ${row.serviceHours??'—'} 小时`,confirmLabel:'撤回补录'}))return;
       try{await revokeSupplement({rowId:row.id});await fresh();}catch(error){reportError(error,'撤回失败');}
      }}):null)))])]:[]));
 }
 const view=button({label:'活动信息查看',onClick:async()=>{try{const content=await loadInformation();if(!disposed)openModal({title:'活动信息',width:1100,body:activityInformationPreview(content),footer:[]});}catch(error){reportError(error,'活动信息加载失败');}}});
 const edit=button({label:'活动信息修改',disabled:true,onClick:async()=>{if(adminEditInformation&&(!editInformation||snapshot.events.find(row=>row._id===event._id)?.approvalAccess?.canEditInformation!==true))return adminEditInformation();if(busy||!editInformation||edit.disabled)return;try{liveEditor=await editInformation(fresh);}catch(error){reportError(error,'活动信息加载失败');}}});
 const upload=button({label:'上传及预览时长表',variant:'primary',onClick:()=>openEditor()});
// 补录入口与初审同权：本活动负责人即可，提交后由主席团逐条确认。
const supplementPositions=()=>runningPositions(snapshot).map(row=>({id:row._id,name:positionOptionLabel(row),event:row}));
const supplement=button({label:'手动添加人员',onClick:async()=>{
 if(busy||!state.canRecord||!addSupplement)return;
 busy=true;render();
 try{
  const latest=loadSupplements?await loadSupplements():null;
  if(latest&&latest.canSupplement!==true)throw Object.assign(new Error('当前账号不能为该活动补录人员'),{status:403});
  busy=false;render();
  liveEditor=manualHoursDialog({key:`supplement:${event._id}`,positions:supplementPositions(),integerTraining:true,searchPeople,
   submit:body=>addSupplement(body),
   loadLatest:async()=>({canSupplement:true,status:'review',positions:supplementPositions(),token:state.token}),
   onSaving:value=>{busy=value;if(!disposed)render();},
   onSaved:fresh,
   onClosed:()=>{liveEditor=null;if(!disposed)render();}});
 }catch(error){if(!disposed)reportError(error,'补录入口加载失败');}
 finally{busy=false;if(!disposed)render();}
}});
 const backToRegistration=button({label:'回退报名中',onClick:()=>{
  if(busy||!reopen)return;const reason=field({label:'回退原因',required:true,multiline:true,maxlength:500});let dialog,saving=false;
  const confirm=button({label:'确认回退',onClick:async()=>{if(saving||!reason.control.reportValidity()||!reason.control.value.trim())return;saving=true;confirm.disabled=true;try{await reopen(reason.control.value.trim());saving=false;await dialog.close();await fresh();}catch(error){reportError(error,'回退未完成，请刷新核对');}finally{saving=false;confirm.disabled=false;}}});
  dialog=openModal({title:'回退到报名中',body:reason,footer:[button({label:'取消',onClick:()=>dialog.close()}),confirm]});dialog.setCloseGuard(()=>!saving);
 }});
 if(event.approvalAccess?.canReopenRegistration===true)actionsNode?.querySelector('.activity-v2-more__menu')?.append(backToRegistration);
// 初审提交后若发现漏了班次（例如某场次状态没跟上项目），需要受控退回口；
// 直接改库既绕过审计、也容易丢失来源摘要。
const reopenReviewButton=button({label:'重新打开初审',onClick:()=>{
 if(busy||!reopenReview||state.status!=='submitted')return;
 const reason=field({label:'退回原因',required:true,multiline:true,maxlength:500});let dialog,saving=false;
 const confirm=button({label:'确认退回',onClick:async()=>{
  if(saving||!reason.control.reportValidity()||!reason.control.value.trim())return;
  saving=true;confirm.disabled=true;
  try{await reopenReview(reason.control.value.trim());saving=false;await dialog.close();await fresh();}
  catch(error){reportError(error,'退回初审未完成，请刷新核对');}
  finally{saving=false;confirm.disabled=false;}
 }});
 dialog=openModal({title:'重新打开时长初审',body:h('div',{class:'stack-3'},notice('退回后各岗位可继续补充初审，已保存的明细会保留；再次提交后进入终审。',{tone:'info'}),reason),footer:[button({label:'取消',onClick:()=>dialog.close()}),confirm]});dialog.setCloseGuard(()=>!saving);
}});
if(event.approvalAccess?.canManageRegistration===true)actionsNode?.querySelector('.activity-v2-more__menu')?.append(reopenReviewButton);
 const download=event.approvalAccess?.canManageRegistration===true?registrationDownloadButton(event,{canDownload:()=>!busy}):null;
 const node=h('div',{class:'activity-registration-workspace activity-running-workspace'},todo,h('div',{class:'activity-draft-toolbar'},view,edit,download,supplement,upload,actionsNode),h('div',{class:'activity-registration-content'},attention.node,tabs,leaves,supplementBox,blocked,h('div',{class:'activity-registration-filters'},filter,summary),batch.node,h('div',{class:'activity-registration-table'},h('table',{},h('thead',{},h('tr',{},...['姓名','学号','时长（小时）','签到','负责人初审'].map(text=>h('th',{scope:'col',text})))),body))));
 const leaveBatch=batchLeaveButton({getRows:()=>busy||event.approvalAccess?.canManageRegistration!==true||!canReviewLeave(event)?[]:snapshot.registrations.filter(r=>snapshot.events.some(e=>e['活动ID']===r['活动ID'])),refresh:fresh,onBusy:value=>{busy=value;if(!disposed)render();}});node.querySelector('.activity-registration-content').prepend(leaveBatch);
 render();return {node,dispose:()=>{disposed=true;liveEditor?.dispose();batch.dispose();},hasUnsaved:()=>liveEditor?.hasUnsaved()||batch.hasUnsaved()||false,isSaving:()=>busy||liveEditor?.isSaving()||batch.isSaving()||false,applyReview(next){if(disposed||busy||liveEditor||batch.hasUnsaved()||next===undefined)return;state=next;render();}};
}
