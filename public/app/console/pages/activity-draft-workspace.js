import {h,setVars} from '../../core/dom.js';
import {bindActivityWorkspaceScroll} from '../activity-workspace-scroll.js';
import {panel,field,button,notice} from '../../ui/primitives.js';
import {openDrawer,confirmAction} from '../../ui/overlay.js';
import {notify,reportError} from '../../core/toast.js';
import {normalizeWorkspaceDraft,workspaceCategories,workspaceNotice,workspaceNoticeWhileEditing,isWorkspaceNoticeAuto,workspaceResponsibleIds} from '../../shared/activity-workspace.js';
import {activityInformationPreview} from './activity-information-preview.js';
import {positionLabel} from '../../shared/position-labels.js';
import {activityProjectPeople} from './activity-project-people.js';
import {SCHEDULE_ACTIVITY_NAMES,scheduleType} from '../../shared/special-activity.js';
import {specialScheduleEditor} from './special-schedule-editor.js';

const flexibleInput={type:'number',min:0,max:10,step:1,inputmode:'numeric',hint:'1–10人；0为关闭'};

/** Inline editor. Its host supplies real, permission-checked persistence; no local storage or demo actors. */
export function activityDraftWorkspace({initial,creationScopes=null,ownerNode,actionsNode,loadResponsibleOptions,loadProjectPeopleOptions,editable=false,allowSubmit=true,saveLabel='保存草稿',showSubmissionActions=true,save,preview,confirmPreview,submit,onSubmitted=()=>{}}) {
  let content=normalizeWorkspaceDraft(initial.content),version=initial.version,id=initial.id;
  let saved=JSON.stringify(content),pristine=saved,manuallyChanged=false,busy=false,uncertain=false,disposed=false,previewSubmit=null;
  let autoNotice=isWorkspaceNoticeAuto(content);
  const controls=new Map(),root=h('div',{class:'activity-draft-workspace'}),form=h('div',{class:'activity-draft-workspace__form'}),fields=h('fieldset',{class:'activity-draft-workspace__fields'}),details=h('div'),status=h('span',{class:'t-caption',role:'status'}),feedback=h('div',{class:'activity-draft-feedback'});
  const dirty=()=>JSON.stringify(content)!==saved;
  let noticeFrame=0,observedWidth=-1;
  function scheduleNoticeSize(){
    cancelAnimationFrame(noticeFrame);noticeFrame=requestAnimationFrame(()=>{
      const node=controls.get('notice');if(disposed||!node?.isConnected)return;
      setVars(node,{'--notice-height':'auto'});const style=getComputedStyle(node),border=parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);setVars(node,{'--notice-height':Math.ceil(Math.max(180,node.scrollHeight+border))+'px'});
    });
  }
  const noticeObserver=new ResizeObserver(entries=>{const width=entries[0].contentRect.width;if(width!==observedWidth){observedWidth=width;scheduleNoticeSize();}});noticeObserver.observe(root);
  const releaseScroll=bindActivityWorkspaceScroll(form,{enabled:()=>root.closest('.activity-v2')!==null});

  function showFeedback(message){
   feedback.replaceChildren();
   if(!message)return;
   const conflict=typeof message==='string'&&/冲突|重叠/.test(message);
   const heading=conflict?'保存未生效：岗位时段与已有报名重叠':'保存未生效，填写内容已保留';
   const detail=conflict?'请保留原岗位时段；如只修改报名截止时间，直接重新保存即可。请按提示修正后重试。':'请按提示修正后重试。';
   const panelNode=notice(detail,{tone:'error',title:`${heading} · ${message}`});
   panelNode.setAttribute('role','alert');panelNode.tabIndex=-1;
   feedback.append(panelNode);
   panelNode.focus();
  }

  function update(key,{automatic=false}={}){if(!automatic)manuallyChanged=true;if(key==='notice')autoNotice=false;else if(autoNotice&&(content.bookingMode||content.notice)){content.notice=workspaceNoticeWhileEditing(content);const noticeControl=controls.get('notice');if(noticeControl)noticeControl.value=content.notice;}if(automatic&&!manuallyChanged)pristine=JSON.stringify(content);scheduleNoticeSize();status.textContent=dirty()?'有未保存的修改':'已保存';if(previewSubmit)previewSubmit.disabled=true;}
  function input(key,label,type='text',extra={}){
    const node=field({name:key,label,type,value:content[key]||'',required:false,...extra,onInput:()=>{if(['region','category','bookingMode'].includes(key))return;content[key]=node.control.value;update(key);}});
    if(['description','deadline'].includes(key))node.classList.add('activity-draft-field-wide');
    if(key==='notice'){node.classList.add('activity-notice-field');node.control.classList.add('activity-notice-input');}
    controls.set(key,node.control);return node;
  }
  const region=input('region','活动地区','text',{options:[{value:'',label:'请选择'}, {value:'nanjing',label:'南京地区'},{value:'suzhou',label:'苏州地区'}]});
  if(creationScopes)for(const option of region.control.options)if(option.value)option.disabled=!creationScopes.some(scope=>scope.region===option.value);
  const category=input('category','活动类别','text',{options:['',...workspaceCategories(content.region)].map(value=>({value,label:value||'请选择'}))});
  function categoryOptions(){const values=workspaceCategories(content.region);if(!values.includes(content.category))content.category='';category.control.replaceChildren(...['',...values].map(value=>h('option',{value,text:value||'请选择'})));category.control.value=content.category;}
  region.control.addEventListener('change',()=>{content.region=region.control.value;categoryOptions();resetResponsible();update();});
  let responsibleSequence=0,responsibleOptions=[];
  const responsibleChoices=h('div',{class:'activity-responsible-choices'});
  const responsible=h('fieldset',{class:'field activity-responsible-picker'},h('legend',{class:'field__label',text:'活动负责人（可多选）'}),responsibleChoices);
  const responsibleMessage=h('span',{class:'t-caption activity-responsible-message','aria-live':'polite'});
  function renderResponsible(selected,loading=false){
    responsible.disabled=loading||!editable;
    const options=[...responsibleOptions,...selected.filter(id=>!responsibleOptions.some(row=>row.id===id)).map(id=>({id,name:loading?id:`${id}（已不在有效名单）`}))];
    responsibleChoices.replaceChildren(...options.map(row=>{
      const label=options.filter(other=>other.name===row.name).length>1?`${row.name}（${row.id}）`:row.name;
      const control=h('input',{type:'checkbox',value:row.id,checked:selected.includes(row.id),on:{change:()=>{
        const ids=workspaceResponsibleIds(content);content.responsibleIds=control.checked?[...ids,row.id]:ids.filter(id=>id!==row.id);content.responsibleId=content.responsibleIds[0]||'';update();
      }}});
      return h('label',{},control,h('span',{text:label}));
    }));
    if(!options.length)responsibleChoices.append(h('span',{class:'t-caption',text:loading?'正在加载负责人名单…':'请选择活动负责人'}));
  }
  category.control.addEventListener('change',()=>{content.category=category.control.value;if(content.category==='排班专项'&&!content.special){content.special={v:1,type:'schedule',dates:[],places:[],cutoffMinutes:1440};content.bookingMode='grouped';content.positions=[];mode.control.value='grouped';}else if(content.category!=='排班专项')delete content.special;resetResponsible();renderDetails();update();});
  function resetResponsible(){if(projectPeople){void projectPeople.refresh({reset:true});return;}content.responsibleId='';content.responsibleIds=[];void refreshResponsible();}
  async function refreshResponsible(){
    const sequence=++responsibleSequence;responsibleOptions=[];
    const selected=workspaceResponsibleIds(content);renderResponsible(selected,true);
    if(!loadResponsibleOptions||!content.region||!content.category){responsibleMessage.textContent=loadResponsibleOptions?'请先选择活动地区和类别':'负责人名单尚未接入';return;}
    responsibleMessage.textContent='正在加载负责人名单…';
    try{const options=await loadResponsibleOptions({region:content.region,category:content.category});if(disposed||sequence!==responsibleSequence)return;
      responsibleOptions=options;renderResponsible(selected);
      responsibleMessage.textContent=selected.some(id=>!options.some(row=>row.id===id))?'请取消已失效的负责人并重新选择':options.length?'':'暂无符合条件的负责人，请联系平台总权限管理员配置活动角色';
    }catch(error){if(!disposed&&sequence===responsibleSequence)responsibleMessage.textContent=error.status===503?'活动权限名单暂不可用，请由超管在管理员中心的「活动权限与负责人配置」中核对':error.message||'负责人名单加载失败，请稍后重试';}
  }
  const projectPeople=loadProjectPeopleOptions&&(initial.ownerId||content.projectOwnerId)?activityProjectPeople({ownerId:initial.ownerId||content.projectOwnerId,getContent:()=>content,load:loadProjectPeopleOptions,onChange:({automatic=false}={})=>update(undefined,{automatic}),editable}):null;
  const mode=input('bookingMode','岗位数量','text',{options:[{value:'',label:'待选择'},{value:'unified',label:'单岗位'},{value:'grouped',label:'多岗位'}]});
  form.append(fields);fields.append(panel({title:'基本信息',body:h('div',{class:'activity-draft-grid'},input('name','活动名称'),region,category,projectPeople?.node||h('div',{class:'stack-2'},responsible,responsibleMessage,ownerNode),input('description','活动说明','text',{multiline:true,rows:3}))}),panel({title:'岗位数量',body:mode}),details);
  let previousMode=content.bookingMode;
  mode.control.addEventListener('change',async()=>{
    const next=mode.control.value;
    if(previousMode&&next!==previousMode&&!await confirmAction({title:'切换岗位数量？',description:'当前岗位安排将清空。',confirmLabel:'切换'})){content.bookingMode=previousMode;mode.control.value=previousMode;return;}
    if(next!==previousMode){content.positions=[];for(const k of ['start','end','location','capacity','flexibleCapacity','serviceHours','trainingHours','travelHours','work'])content[k]='';}
    content.bookingMode=next;previousMode=next;renderDetails();update();
  });
  function positionTable(){
    const headings=['岗位与人数','日期与时间','地点与工作','时长（小时）','操作'];
    const cards=content.positions.map((p,index)=>{
      const row=h('article',{class:'activity-position-card',data:{position:'true'}});
      const cells=headings.map(label=>h('div',{class:'activity-position-cell',data:{label}}));
      const head=h('header',{class:'activity-position-card__head'},h('div',{class:'activity-position-card__title'},h('strong',{class:'activity-position-label',text:positionLabel(index+1)}),h('span',{class:'t-caption',text:p.name||'未命名岗位'})),h('div',{class:'activity-position-card__actions'},button({label:'复制',size:'sm',onClick:()=>{content.positions.push({...p,id:crypto.randomUUID()});renderDetails();update();}}),button({label:'删除',variant:'ghost',size:'sm',onClick:()=>{content.positions=content.positions.filter(x=>x.id!==p.id);renderDetails();update();}})));
      for(const [key,label,type]of [['name','岗位名称','text'],['date','日期','date'],['start','开始时间','time'],['end','结束时间','time'],['location','地点','text'],['capacity','人数','number'],['serviceHours','服务时长','number'],['trainingHours','培训时长','number'],['travelHours','交通时长','number'],['work','工作内容','text']]){
        const f=field({label,value:p[key],type,required:false,step:type==='time'?60:'any',onInput:()=>{p[key]=f.control.value;update();}});cells[['name','capacity'].includes(key)?0:['date','start','end'].includes(key)?1:['location','work'].includes(key)?2:3].append(f);
      }
      const flexible=field({label:'弹性名额',name:'flexibleCapacity',value:p.flexibleCapacity||'0',...flexibleInput,onInput:()=>{p.flexibleCapacity=flexible.control.value;update();}});cells[0].append(flexible);
      cells[4].hidden=true;
      row.append(head,h('div',{class:'activity-position-card__body'},cells[0],cells[1],cells[2],cells[3],cells[4]));
      return row;
    });
    return h('div',{class:'activity-draft-table activity-position-cards'},h('div',{class:'activity-position-columns','aria-hidden':'true'},...headings.map(text=>h('span',{text}))),...cards);
  }
  function renderDetails(){
    const special=content.special&&scheduleType(content.special.type);
    mode.closest('.panel')?.toggleAttribute('hidden',Boolean(special));
    const name=controls.get('name');let suggestions=root.querySelector('datalist.special-activity-names');
    if(!suggestions){suggestions=h('datalist',{id:'special-names-'+crypto.randomUUID(),class:'special-activity-names'},...SCHEDULE_ACTIVITY_NAMES.map(value=>h('option',{value})));root.append(suggestions);}
    if(content.category==='排班专项')name?.setAttribute('list',suggestions.id);else name?.removeAttribute('list');
    details.replaceChildren();if(!content.bookingMode)return;
    const arrange=h('div',{class:'activity-draft-grid'},input('deadline','报名截止时间（北京时间）','datetime-local'),input('date','活动开始日期','date'),input('endDate','活动结束日期','date'));
    if(content.bookingMode==='unified')for(const [key,label,type]of [['start','开始时间','time'],['end','结束时间','time'],['location','地点','text'],['capacity','报名人数','number'],['serviceHours','服务时长','number'],['trainingHours','培训时长','number'],['travelHours','交通时长','number'],['work','工作内容','text']]){
      arrange.append(input(key,label,type,{step:type==='time'?60:'any'}));
      if(key==='capacity')arrange.append(input('flexibleCapacity','弹性名额','number',{value:content.flexibleCapacity||'0',...flexibleInput}));
    }
    if(special)details.append(specialScheduleEditor({content,onChange:()=>update()}));
    else details.append(panel({title:'活动安排',body:arrange}));
    if(content.bookingMode==='grouped'&&!special)details.append(panel({title:'岗位安排',body:h('div',{class:'stack-3'},positionTable(),button({label:'添加岗位',onClick:()=>{content.positions.push({id:crypto.randomUUID(),name:'',date:content.date,start:'',end:'',campus:'',location:'',capacity:'',serviceHours:'',trainingHours:'',travelHours:'',work:''});renderDetails();update();}}))}));
    details.append(panel({title:'通知信息编辑',body:h('div',{class:'activity-draft-grid'},input('qqGroup','QQ群号','text',{required:true,maxlength:30,hint:'必填，预览提交前请填写5至30位数字；报名邮件使用此群号。'}),input('invitation','邀请链接','url',{maxlength:500}),input('notes','注意事项','text',{multiline:true,rows:3,maxlength:500}))}));
    const text=input('notice','通知正文','text',{multiline:true,rows:7});
    details.append(panel({title:'报名通知',actions:[button({label:'根据安排生成通知',onClick:async()=>{if(content.notice&&!await confirmAction({title:'替换通知正文？',description:'根据当前活动和岗位安排重新生成。',confirmLabel:'替换'}))return;try{content.notice=workspaceNotice(content);}catch(error){showFeedback(error.message);return;}autoNotice=true;text.control.value=content.notice;update();}})],body:text}));
    fields.disabled=!editable||busy;scheduleNoticeSize();
  }
  async function run(action,{readOnly=false}={}){
    if(!editable&&!readOnly||busy||uncertain||disposed)return;
    busy=true;fields.disabled=true;for(const b of [viewButton,editButton,saveButton,previewButton])b.disabled=true;
    try{await action();showFeedback('');}catch(error){if(error?.code==='workspace_schedule_conflict'||error?.code==='registration_schedule_conflict'||/重叠|冲突/.test(error?.message||''))showFeedback(error.message);else showFeedback('');if(!readOnly&&!error.status&&error.statusCode===undefined){uncertain=true;notify.warning('操作结果待核对','请重新加载活动确认结果，不要重复提交。');}else reportError(error,readOnly?'信息加载失败，请重试':'操作未完成，输入已保留');}
    finally{busy=false;if(!disposed){fields.disabled=!editable;viewButton.disabled=uncertain;editButton.disabled=saveButton.disabled=previewButton.disabled=!editable||uncertain;if(previewSubmit)previewSubmit.disabled=uncertain||dirty()||previewSubmit.dataset.unavailable==='true';}}
  }
  const saveButton=button({label:saveLabel,onClick:()=>run(async()=>{const result=await save({id,expectedVersion:version,content:normalizeWorkspaceDraft(content)});if(disposed)return;id=result.id;version=result.version;content=normalizeWorkspaceDraft(result.content);if(result.access?.canEdit===false)editable=false;saved=JSON.stringify(content);pristine=saved;manuallyChanged=false;for(const [key,control] of controls)control.value=content[key]||(key==='flexibleCapacity'?'0':'');projectPeople?.sync();if(content.special)renderDetails();scheduleNoticeSize();status.textContent='已保存';})});
  async function showPreview(confirmable){
    if(confirmable&&dirty()){notify.warning('请先保存草稿');return;}
    const data=await preview(id,{expectedVersion:version});if(disposed)return;
    const d=data.content;
    const responsibleName=workspaceResponsibleIds(d).map(id=>{const name=responsibleOptions.find(row=>row.id===id)?.name;return name?responsibleOptions.filter(row=>row.name===name).length>1?`${name}（${id}）`:name:id;}).join('、')||'未选择';
    const complete=data.errors?.length===0;
    const body=h('div',{class:'stack-4'},activityInformationPreview({content:d,responsibleName,...projectPeople?.previewNames()}),!complete?notice((data.errors||[]).join('；'),{tone:'warning'}):null);
    let drawer,submitting=false;const confirm=button({label:'提交审核',variant:'primary',onClick:()=>run(async()=>{if(dirty())return;submitting=true;confirm.disabled=true;try{await confirmPreview(id,{expectedVersion:version,digest:data.digest});await submit(id,{expectedVersion:version,digest:data.digest});saved=JSON.stringify(content);submitting=false;await drawer.close();await onSubmitted(id);}finally{submitting=false;}})});confirm.dataset.unavailable=String(!complete||!allowSubmit);confirm.disabled=!complete||!allowSubmit;previewSubmit=confirm;
    drawer=openDrawer({title:confirmable?'完整活动预览':'活动信息',width:1100,body,footer:[button({label:'返回',onClick:()=>drawer.close()}),...(confirmable&&editable?[confirm]:[])]});
    drawer.setCloseGuard(()=>!submitting);
  }
  const viewButton=button({label:'活动信息查看',onClick:()=>run(()=>showPreview(false),{readOnly:true})});
  const editButton=button({label:'活动信息修改',disabled:!editable,onClick:()=>{if(editable&&!busy&&!uncertain)controls.get('name')?.focus();}});
  const previewButton=button({label:'预览并提交',variant:'primary',onClick:()=>run(()=>showPreview(true),{readOnly:true})});
  root.append(h('div',{class:'activity-draft-toolbar'},viewButton,editButton,h('span',{class:'activity-draft-toolbar__divider','aria-hidden':'true'}),saveButton,...(showSubmissionActions?[previewButton]:[]),status,actionsNode),feedback,form);
  renderDetails();for(const b of [saveButton,previewButton])b.disabled=!editable;
  if(projectPeople)void projectPeople.refresh();else void refreshResponsible();
  return {node:root,saveButton,previewButton:showSubmissionActions?previewButton:null,hasUnsaved:()=>JSON.stringify(content)!==pristine,isSaving:()=>busy,dispose:()=>{disposed=true;projectPeople?.dispose();releaseScroll();cancelAnimationFrame(noticeFrame);noticeObserver.disconnect();},getId:()=>id};
}
