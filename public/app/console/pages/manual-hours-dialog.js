import {h} from '../../core/dom.js';
import {button,field,notice} from '../../ui/primitives.js';
import {openModal,confirmAction} from '../../ui/overlay.js';
import {notify,reportError} from '../../core/toast.js';
import {hoursFields,entryValues} from './hours-fields.js';
import {canResumeManualHoursDraft,manualHoursClosePrompt} from '../../shared/activity-running.js';
import {finalTrainingHours} from '../../shared/activity-final-hours.js';
import {getSessionState} from '../../core/api.js';

/**
 * 补录人员对话框。
 *
 * 身份不再手填：只能从「已注册且启用的平台账号」里检索选择，选中后学号、院系自动带出。
 * 未注册的人没有检索源，也就无法补录——否则会写出一条 `manual:学号` 的台账行，
 * 汇总时既找不到人也无法入账。`searchPeople` 缺省时才退回手填（供无目录环境降级）。
 */
export function manualHoursDialog({key,positions,token,submit,loadLatest,onSaved,resume,integerTraining=false,searchPeople=null,onSaving=()=>{},onClosed=()=>{}}){
 const user=getSessionState().user,storageKey=`manual-hours:${user?.username||user?.accountId||''}:${key}`;let draft;
 try{draft=JSON.parse(sessionStorage.getItem(storageKey)||'null');}catch{/* Storage is optional. */}
 if(!canResumeManualHoursDraft(positions,draft,Boolean(resume)))draft=null;
 let saved=Boolean(draft);
 if(!draft&&resume)draft={...resume,submitted:{...resume,...(token?{token}: {})}};
 // 只有「写入可能已经发生」的失败才锁表单：网络中断、读超时、5xx，以及必须原样重放的
 // 版本冲突。4xx 是业务拒绝——服务端在写入前就抛出了，操作人改了内容就能再提交；
 // 把它们也当成「结果待核对」会让窗口永久锁死，既改不了也加不了别人。
 const needsReconcile=error=>!error?.status||error.status===408||error.status>=500||['manual_hours_version_conflict','manual_hours_closed'].includes(error.code);
 let requestId=draft?.requestId||crypto.randomUUID();
 let saving=false,uncertain=!!draft?.submitted,dirty=!!draft,dialog,submitted=draft?.submitted;
 // 只认已注册账号：草稿里没有 accountId 的（历史补录）一律要求重新选择。
 let picked=draft?.accountId?{accountId:draft.accountId,name:draft.name||'',studentId:draft.studentId||'',department:draft.department||''}:null;
 let searchTimer=null;
 const searchInput=h('input',{class:'input',type:'search',autocomplete:'off',placeholder:searchPeople?'输入姓名或学号，从已注册成员中选择':'输入姓名','aria-label':'搜索补录人员',value:picked?`${picked.name}（${picked.studentId}）`:(draft?.name?`${draft.name}（${draft.studentId||''}）`:'')});
 const resultsBox=h('div',{class:'stack-2 hours-supplement-results'});
 const pickedBox=h('div',{class:'t-caption'});
 const email=field({label:'邮箱（可选）',value:draft?.email||'',maxlength:160,type:'email'});
 const searchHint=h('p',{class:'t-caption',text:searchPeople?'可选择已注册且启用的平台成员；仅输入姓名或学号后将从平台目录检索。':'当前环境未接入人员目录，请手工填写姓名、学号与院系。'});
 const manualName=field({label:'姓名',required:true,value:draft?.name||'',maxlength:80});
 const manualStudent=field({label:'学号',required:true,value:draft?.studentId||'',maxlength:32});
 const manualDepartment=field({label:'院系',required:true,value:draft?.department||'',maxlength:120});
 // field() 返回的就是可挂载的节点本身（带 .control / .setError），没有 .node 子属性。
 const manualIdentity=h('div',{class:'activity-draft-grid',hidden:Boolean(searchPeople)},manualName,manualStudent,manualDepartment);
 function paintPicked(){
  if(!searchPeople){pickedBox.replaceChildren();resultsBox.replaceChildren();return;}
  pickedBox.replaceChildren(h('span',{class:picked?'hours-supplement-results__picked':'',text:picked?`已选：${picked.name} · ${picked.studentId} · ${picked.department||'院系未填'}`:'尚未选择成员；请从下方结果中点选。"已注册"指平台账号，姓名或学号至少输入 2 个字。'}));
  if(picked)resultsBox.replaceChildren();
 }
 function identityValue(){
  if(searchPeople)return picked;
  return {name:manualName.control.value.trim(),studentId:manualStudent.control.value.trim(),department:manualDepartment.control.value.trim(),email:email.control.value.trim()};
 }
 async function runSearch(){
  if(!searchPeople)return;
  const query=searchInput.value.trim();
  if(query.length<2){resultsBox.replaceChildren(h('p',{class:'t-caption',text:'请至少输入 2 个字或数字再检索。'}));return;}
  resultsBox.replaceChildren(h('p',{class:'t-caption',text:'正在检索…'}));
  try{
   const items=await searchPeople(query);
   if(!Array.isArray(items)||!items.length){
    resultsBox.replaceChildren(h('p',{class:'t-caption',text:'没有匹配到已注册且启用的平台成员。请确认输入的姓名或学号与平台账号一致；未注册的人无法补录。'}));
    return;
   }
    resultsBox.replaceChildren(...items.map(item=>button({label:`${item.name} · ${item.studentId}${item.department?` · ${item.department}`:''}`,size:'sm',variant:'ghost',onClick:()=>{
    picked={accountId:item.accountId,name:item.name,studentId:item.studentId,department:item.department||''};
    searchInput.value=`${picked.name}（${picked.studentId}）`;
    paintPicked();dirty=true;remember();
   }})));
  }catch(error){resultsBox.replaceChildren(h('p',{class:'t-caption',text:error?.message||'检索失败，请稍后重试'}));}
 }
 searchInput.addEventListener('input',()=>{
  if(!searchPeople)return;
  picked=null;paintPicked();dirty=true;
  clearTimeout(searchTimer);
  searchTimer=setTimeout(()=>{void runSearch();},250);
 });
 const feedback=h('div',{role:'status'}),detailsHost=h('div');let details;
 // 分岗位活动必须显式选择岗位：默认落在第一岗位会让整批补录人员记到同一个岗位上。
 // 单岗位项目没有第二选项，直接绑定该岗位，不额外要求操作人再点一次。
 const multiplePositions=positions.length>1;
 const position=field({label:multiplePositions?'实际服务岗位':'实际服务班次',required:true,value:draft?.eventId||(multiplePositions?'':positions[0]?.id||''),options:[...(multiplePositions?[{value:'',label:'请选择实际岗位'}]:[]),...positions.map(row=>({value:row.id,label:row.name}))],onInput:()=>resetDetails()});
 const reason=field({label:'补录依据',required:true,multiline:true,maxlength:500,value:draft?.reason||'',hint:'说明实际服务情况及核对依据。'});
 const checked=h('input',{type:'checkbox',checked:!!draft?.evidenceChecked,'aria-label':'已核对实际服务及补录依据'});
 checked.style.accentColor='var(--success, #23834b)';
 function resetDetails(){
  const selected=positions.find(row=>row.id===position.control.value);
  if(!selected){
   // 未选岗位就没有可用的预设时长与工作内容：给一句提示，不留一份空字段让人以为要手填。
   // 恢复未选岗的草稿后，首次选择岗位时应使用该岗位的预设明细。
   draft=null;
   checked.checked=false;
   details=null;
   detailsHost.replaceChildren(notice('先选择实际岗位，系统会带出该岗位的预设时长与工作内容。',{tone:'neutral'}));
   return;
  }
  const event=selected.event||{},values=draft?.details||entryValues(null,{报名日期:event['报名日期'],报名时段:event['报名时段']},event);if(integerTraining&&Number.isFinite(Number(values.trainingHours)))values.trainingHours=finalTrainingHours(values.trainingHours);details=hoursFields(values);if(integerTraining)details.node.querySelector('[data-hour-field="trainingHours"] input')?.setAttribute('step','1');draft=null;detailsHost.replaceChildren(details.node);
 }
 const payload=()=>{
  const identity=identityValue()||{};
  return {requestId,eventId:position.control.value,...(identity.accountId?{accountId:identity.accountId}:{}),
   name:identity.name||'',studentId:identity.studentId||'',department:identity.department||'',email:identity.email||'',
   details:details?details.values():{},reason:reason.control.value.trim(),evidenceChecked:checked.checked,...(token?{token}: {})};
 };
 const remember=()=>{
  try{
   sessionStorage.setItem(storageKey,JSON.stringify({...payload(),...(submitted?{submitted}: {})}));
   saved=true;
  }catch{saved=false;}
 };
 function lock(){for(const node of body.querySelectorAll('input,select,textarea,button'))node.disabled=saving||uncertain;save.disabled=saving;save.querySelector('span').textContent=uncertain?'核对并重试':'添加人员';cancel.disabled=saving;}
 const save=button({label:'添加人员',variant:'primary',onClick:async()=>{
  if(saving)return;
  const reconciling=Boolean(submitted);
  if(!submitted){
   if(searchPeople&&!picked){feedback.replaceChildren(notice('请从搜索结果中选择一名已注册且启用的平台成员，再添加人员。',{tone:'warning'}));searchInput.focus();return;}
   if(!searchPeople&&!Object.values({manualName,manualStudent,manualDepartment}).every(node=>node.control.reportValidity()))return;
   if(!positions.some(row=>row.id===position.control.value)){
    // 岗位是补录的核心归属：没选就不能提交，否则会默认记到某个岗位上。
    feedback.replaceChildren(notice('请选择实际服务岗位后再提交',{tone:'warning'}));
    position.querySelector('.select-menu__trigger')?.focus();
    return;
   }
   if(!details||!details.valid()||!reason.control.reportValidity())return;
   if(!checked.checked){feedback.replaceChildren(notice('请先核对实际服务及补录依据',{tone:'warning'}));return;}
   submitted=payload();remember();
  }
  saving=true;onSaving(true);lock();
  try{
   if(reconciling&&loadLatest){
    const latest=await loadLatest();
    if(!latest||latest.status==='exported')throw Object.assign(Error('最终表已归档，不能继续补录，请关闭窗口核对最终名单'),{status:409,code:'manual_hours_closed'});
    if(latest.canSupplement!==true&&latest.canRecord!==true&&latest.canEdit!==true)throw Object.assign(Error('当前账号已无补录权限，请关闭窗口核对'),{status:409,code:'manual_hours_closed'});
    if(!latest.positions?.some(row=>row.id===submitted.eventId))throw Object.assign(Error('原服务班次已变化，请关闭窗口核对；填写内容已保留'),{status:409,code:'manual_hours_closed'});
    if(typeof latest.token!=='string'||!latest.token)throw Error('最新时长表版本未读取完整，请稍后核对重试');
    // Keep the immutable business request and its idempotency identity. Only the
    // separately validated version changes; never replay with a cached token.
    token=latest.token;submitted={...submitted,token};remember();
   }
   await submit(submitted);try{sessionStorage.removeItem(storageKey);}catch{/* Already persisted on the server. */}dirty=false;saving=false;await dialog.close();try{await onSaved?.();}catch(error){reportError(error,'人员已添加，列表刷新失败，请刷新核对');}notify.success('人员已添加，等待主席团确认后计入导出');
  }
  catch(error){
   const closed=error.code==='manual_hours_closed';
   uncertain=needsReconcile(error);
   if(!uncertain){submitted=null;requestId=crypto.randomUUID();}
   // 这个窗口已经走不下去了：留着草稿只会让每次重开都锁在同一份内容上，
   // 连带别人也补录不了。清掉后重开就是一份干净的表单。
   if(closed){saved=false;try{sessionStorage.removeItem(storageKey);}catch{/* Storage is optional. */}}else remember();
   reportError(error,'人员补录未完成');
   feedback.replaceChildren(notice(uncertain?'填写内容已保留，请在此窗口核对并重试，避免重复添加。':closed?error.message:`${error.message}；填写内容仍可修改后重新提交。`,{tone:'warning'}));
  }
  finally{saving=false;onSaving(false);lock();}
 }});
 const cancel=button({label:'关闭',onClick:()=>dialog.close()});
 const body=h('div',{class:'stack-3'},
  notice('补录人员会同步到活动报名总表，并保留人工核验依据；主席团确认后才计入导出表。',{tone:'neutral'}),
  feedback,
  searchPeople?h('div',{class:'stack-2'},h('div',{class:'t-caption',text:'补录人员（必选）'}),searchInput,searchHint,pickedBox,resultsBox):null,
  manualIdentity,email,
  position,detailsHost,reason,
  h('label',{},checked,' 已核对实际服务及补录依据'));
 resetDetails();paintPicked();body.addEventListener('input',()=>{dirty=true;remember();});body.addEventListener('change',()=>{dirty=true;remember();});
 dialog=openModal({title:'手动添加时长人员',width:850,body,footer:[cancel,save],onClose:onClosed});
 dialog.setCloseGuard(async()=>{
  if(saving)return false;
  if(!dirty)return true;
  return await confirmAction(manualHoursClosePrompt(saved))&&!saving;
 });
 lock();return dialog;
}
