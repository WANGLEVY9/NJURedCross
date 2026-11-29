import {setFormControlsLocked} from '../../ui/form-lock.js';
import {h} from '../../core/dom.js';
import {request} from '../../core/api.js';
import {button,field,notice} from '../../ui/primitives.js';
import {openModal,confirmAction} from '../../ui/overlay.js';
import {reportError,notify} from '../../core/toast.js';
import {ACTIVITY_CATEGORY_OPTIONS} from '../../shared/activity-taxonomy.js';

const labels={R01:'南京综事活动发起与负责',R02:'南京博爱活动发起与负责',R03:'南京生命活动发起与负责',R04:'苏州活动发起与负责',R05:'南京终审',R06:'苏州终审',R11:'平台总权限'};
const shortLabels={R01:'综事发起',R02:'博爱发起',R03:'生命发起',R04:'苏州发起',R05:'南京终审',R06:'苏州终审',R11:'平台总权限'};
const roleDescriptions={R01:'本人被指定为负责人',R02:'本人被指定为负责人',R03:'本人被指定为负责人',R04:'本人被指定为负责人',R05:'时长终审',R06:'时长终审',R11:'仅平台总权限账号'};
const directCentres={R01:['综事中心'],R02:['博爱中心'],R03:['生命中心'],R05:['综事中心','博爱中心','生命中心'],R11:['主席团专项','博爱中心','生命中心','综事中心','排班专项','一加助残专项','献血车专项']};
const centreOrder=['主席团专项','博爱中心','生命中心','综事中心','排班专项','一加助残专项','献血车专项'];
const externalCategories=['主席团专项','排班专项','一加助残专项','献血车专项'];
const regions=[{value:'nanjing',label:'南京主任团／主席团'},{value:'suzhou',label:'苏州主任团／主席团'}];

export async function configureWorkspaceRoles(onSaved){
 try{
  const path='/api/volunteer/workflow/workspace-drafts/role-settings',data=(await request(path,{fresh:true})).result;
  let assignments=structuredClone(data.assignments),busy=false,uncertain=false,committed=false,modal;
  let selected=assignments[0]||null,addMode=false,selectedRegion='',filterText='',filterCentre='全部';
  const roster=h('div',{class:'role-roster',role:'listbox','aria-label':'按中心分组的人员名单'});
  const overview=h('div',{class:'role-overview'});
  const editor=h('div',{class:'role-editor'});
  const feedback=h('div',{class:'role-inline-feedback','aria-live':'polite'});
  const search=h('input',{class:'input role-search',type:'search',placeholder:'搜索姓名',value:filterText,'aria-label':'搜索负责人',on:{input:event=>{filterText=event.target.value.trim();renderRoster();}}});
  const centreFilter=h('div',{class:'role-filter-chips',role:'group','aria-label':'按中心筛选'});
  const personFor=item=>data.accounts.find(row=>row.id===item.accountId);
  const nameCounts=new Map();
  for(const account of data.accounts){const name=account.name||'未命名负责人';nameCounts.set(name,(nameCounts.get(name)||0)+1);}
  const nameOrdinals=new Map();
  for(const account of [...data.accounts].sort((a,b)=>a.id.localeCompare(b.id))){
   const name=account.name||'未命名负责人',next=(nameOrdinals.get(name)||0)+1;
   nameOrdinals.set(name,next);
  }
  const displayName=row=>row?.name||'未命名负责人';
  const nameFor=item=>displayName(personFor(item));
  const regionFor=item=>item.roles?.includes('R11')?'平台总权限':item.roles?.some(role=>['R04','R06'].includes(role))?'苏州':'南京';
  function availableAccounts(item){const used=new Set(assignments.filter(row=>row!==item).map(row=>row.accountId).filter(Boolean));return data.accounts.filter(row=>!used.has(row.id)||row.id===item.accountId);}
  function accountLabel(row){return displayName(row);}
  function centresFor(item){
   const centres=new Set();
   for(const role of item.roles||[])for(const centre of directCentres[role]||[])centres.add(centre);
   for(const centre of [...(item.initialCategories||[]),...(item.finalCategories||[])])if(centreOrder.includes(centre))centres.add(centre);
   if(!centres.size)centres.add(regionFor(item)==='苏州'?'苏州地区':'待分组');
   return [...centres].sort((a,b)=>centreOrder.indexOf(a)-centreOrder.indexOf(b));
  }
  function scopeSummary(item){
   const roles=(item.roles||[]).map(role=>shortLabels[role]||role);
   const categories=[...(item.finalCategories||[]).map(value=>`终审：${value}`),...(item.initialCategories||[]).map(value=>`专项：${value}`)];
   return [...roles,...categories].join(' · ')||'尚未配置权限';
  }
  function flash(text,tone='success'){feedback.replaceChildren(notice(text,{tone}));}
  function syncAccountChoices(){add.disabled=busy||uncertain||!data.accounts.some(account=>!assignments.some(item=>item.accountId===account.id));syncAddButtons();}
  const scopeWarning=()=>{
   const affected=assignments.filter(item=>item.accountId&&data.accounts.some(row=>row.id===item.accountId&&row.hasEventsScope===false));
   if(!affected.length)return null;
   return notice(`有 ${affected.length} 位负责人缺少「活动管理」模块权限，保存会被拒绝。请先在账号管理中补上该权限。`,{tone:'warning'});
  };
  const choice=(item,key,value,label,ariaLabel=label)=>{
   const checked=(item[key]||[]).includes(value);
   const input=h('input',{type:'checkbox',checked,'aria-label':ariaLabel,'aria-description':roleDescriptions[value]||'',on:{change:()=>{
    const next=new Set(item[key]||[]);if(input.checked)next.add(value);else next.delete(value);
    item[key]=[...next];input.closest('.role-choice')?.classList.toggle('is-selected',input.checked);
    renderOverview();renderRoster();
   }}});
   return h('label',{class:['role-choice',checked?'is-selected':null].filter(Boolean)},input,
    h('span',{class:'role-choice__text'},h('span',{class:'role-choice__label',text:label})));
  };
  const choices=(item,key,entries,prefix='')=>h('div',{class:'role-choice-grid'},...entries.map(([value,label])=>choice(item,key,value,label,prefix?`${prefix} ${label}`:label)));
  function renderOverview(){
   const people=assignments.filter(item=>item.accountId).length;
   const centres=new Set(assignments.flatMap(item=>item.accountId?centresFor(item):[])).size;
   const global=assignments.filter(item=>item.roles?.includes('R11')).length;
   const missing=assignments.filter(item=>item.accountId&&personFor(item)?.hasEventsScope===false).length;
   overview.replaceChildren(
    h('div',{class:'role-overview__item'},h('span',{text:'已配置人员'}),h('strong',{text:String(people)})),
    h('div',{class:'role-overview__item'},h('span',{text:'涉及中心／组织'}),h('strong',{text:String(centres)})),
    h('div',{class:'role-overview__item'},h('span',{text:'平台总权限'}),h('strong',{text:String(global)})),
    h('div',{class:['role-overview__item',missing?'is-alert':null].filter(Boolean)},h('span',{text:'待补模块权限'}),h('strong',{text:String(missing)})));
   centreFilter.replaceChildren(...['全部',...centreOrder,'苏州地区','待分组'].map(value=>{
    const count=value==='全部'?people:assignments.filter(item=>item.accountId&&centresFor(item).includes(value)).length;
    return h('button',{class:['role-filter-chip',filterCentre===value?'is-active':null].filter(Boolean),type:'button','aria-pressed':String(filterCentre===value),on:{click:()=>{filterCentre=value;renderRoster();}}},h('span',{text:value}),h('span',{class:'role-filter-chip__count',text:String(count)}));
   }));
  }
  function renderRoster(){
   const groups=new Map();
   for(const item of assignments.filter(row=>row.accountId||!row.roles?.length)){
    const text=`${nameFor(item)} ${item.accountId||''} ${scopeSummary(item)}`.toLocaleLowerCase();
    if(filterText&&!text.includes(filterText.toLocaleLowerCase()))continue;
    for(const centre of centresFor(item)){
     if(filterCentre!=='全部'&&centre!==filterCentre)continue;
     if(!groups.has(centre))groups.set(centre,[]);
     groups.get(centre).push(item);
    }
   }
   if(!groups.size){roster.replaceChildren(h('div',{class:'role-empty',text:filterText||filterCentre!=='全部'?'没有匹配的人员，试试其他中心或关键词。':'还没有配置负责人。点击「添加负责人」开始。'}));return;}
   roster.replaceChildren(...[...groups].map(([centre,items])=>{
    const rows=items.map(item=>{
     const active=item===selected&&!addMode;
     const select=()=>{selected=item;addMode=false;selectedRegion='';renderAll();};
     return h('div',{class:['role-person',active?'is-active':null].filter(Boolean),role:'option','aria-selected':String(active),tabindex:0,on:{click:select,keydown:event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select();}}}},
      h('span',{class:'role-person__avatar',text:nameFor(item).slice(0,1),attrs:{'aria-hidden':'true'}}),
      h('span',{class:'role-person__body'},h('b',{text:nameFor(item)}),h('span',{class:'role-person__scope',text:scopeSummary(item),attrs:{'aria-hidden':'true'}})),
      personFor(item)?.hasEventsScope===false?h('span',{class:'role-person__alert',text:'缺少模块权限'}):null,
      h('span',{class:'role-person__edit',text:active?'编辑中':'配置'}));
    });
    return h('section',{class:'role-group'},h('header',{class:'role-group__head'},h('h4',{text:centre}),h('span',{class:'badge badge--count',text:String(items.length)})),h('div',{class:'role-group__people'},...rows));
   }));
  }
  function renderEditor(){
   if(addMode&&!assignments.some(item=>!item.accountId)){
    selected={accountId:'',roles:[],finalCategories:[],initialCategories:[]};assignments.push(selected);addMode=false;
   }
   if(!selected||!assignments.includes(selected)){
    editor.replaceChildren(h('div',{class:'role-editor__empty'},h('h3',{text:'选择一位负责人'}),h('p',{class:'t-caption',text:'从左侧名单选择人员编辑权限，或点击「添加负责人」配置新账号。'})));return;
   }
   const item=selected;
   const account=field({label:'人员',options:[{value:'',label:'请选择人员'},...availableAccounts(item).map(row=>({value:row.id,label:accountLabel(row)}))],value:item.accountId,onInput:event=>{
    const id=event.target.value;
    if(id&&assignments.some(row=>row!==item&&row.accountId===id)){event.target.value=item.accountId;notify.warning('该账号已配置活动权限','请从名单中选择对应人员修改。');return;}
    item.accountId=id;renderAll();flash(id?'账号已关联，请继续配置权限。':'已清空账号，请重新选择。',id?'success':'warning');
   }});
   const region=field({label:'配置地区',options:[{value:'',label:'待选择'},...regions.map(row=>({value:row.value,label:row.label}))],value:selectedRegion,onInput:event=>{selectedRegion=event.target.value;renderEditor();}});
   const section=(title,description,content)=>h('div',{class:'role-editor__section'},h('div',{class:'role-editor__head'},h('h4',{text:title}),description?h('p',{class:'t-caption',text:description}):null),content);
   const scope=h('div',{class:'role-editor__sections'},
    section('人员',null,account),
    section('配置地区','切换地区不会删除已有权限。',region));
   if(selectedRegion==='nanjing'){
    scope.append(
     section('活动发起与负责',null,choices(item,'roles',[['R01',labels.R01],['R02',labels.R02],['R03',labels.R03],['R05',labels.R05]],'角色')),
     section('审批与发布范围',null,choices(item,'finalCategories',ACTIVITY_CATEGORY_OPTIONS.map(value=>[value,value]),'终审类别')),
     section('专项活动范围',null,choices(item,'initialCategories',externalCategories.map(value=>[value,value]),'专项类别')));
   }else if(selectedRegion==='suzhou'){
    scope.append(section('苏州权限',null,choices(item,'roles',[['R04',labels.R04],['R06',labels.R06]],'角色')));
   }else scope.append(h('p',{class:'role-editor__placeholder',text:'选择地区后配置权限。'}));
   scope.append(section('平台总权限',null,choices(item,'roles',[['R11',labels.R11]],'角色')));
   const original=assignments.find(row=>row.accountId===item.accountId&&row!==item);
   const remove=button({label:'移除该负责人',variant:'danger',onClick:async()=>{
    if(busy)return;
    const name=nameFor(item),confirmed=await confirmAction({title:'移除该负责人的活动权限？',description:`${name} 的全部活动权限将从本次保存中移除。`,confirmLabel:'移除权限',tone:'danger'});
    if(!confirmed)return;
    assignments=assignments.filter(row=>row!==item);selected=assignments[0]||null;selectedRegion='';renderAll();flash(`已从待保存配置中移除 ${name}，保存后生效。`,'warning');
   }});
   editor.replaceChildren(
    h('div',{class:'role-editor__header'},h('div',{class:'stack-1'},h('h3',{text:nameFor(item)})),remove),
    scope,
    ...(original?[notice('该账号已有配置条目，请勿重复添加。',{tone:'warning'})]:[]));
  }
  function renderAll(){renderOverview();renderRoster();renderEditor();syncAccountChoices();}
  const save=button({label:'保存活动权限',variant:'primary',onClick:async()=>{
   if(busy)return;busy=true;save.disabled=true;setFormControlsLocked(roster,true);setFormControlsLocked(editor,true);add.disabled=true;
   try{await request(path,{method:'PUT',body:{version:data.version,assignments}});committed=true;await modal.close();notify.success('活动权限已更新');await onSaved();}
   catch(error){uncertain=!error.status||error.status>=500;reportError(error,'权限配置未保存');flash(uncertain?'保存结果待核对，请关闭后重新打开配置核对，勿重复保存。':'请核对配置后重试。','warning');}
   finally{busy=false;save.disabled=uncertain;setFormControlsLocked(roster,uncertain);setFormControlsLocked(editor,uncertain);syncAccountChoices();}
  }});
  function syncAddButtons(){for(const node of document.querySelectorAll('.role-workspace .role-add-button'))node.disabled=add.disabled;}
  const add=button({label:'添加负责人',iconName:'plus',onClick:()=>{
   if(busy)return;
   if(!data.accounts.some(account=>!assignments.some(item=>item.accountId===account.id))){notify.warning('没有可添加的账号','所有已验证管理账号都已配置活动权限。');return;}
   if(assignments.some(item=>!item.accountId)){selected=assignments.find(item=>!item.accountId);addMode=false;selectedRegion='';renderAll();flash('请先为新建条目选择账号。','info');return;}
   addMode=true;selected=null;selectedRegion='';renderAll();flash('已新建待配置条目，请选择账号。','info');
  }});
  add.classList.add('role-add-button');
  renderAll();
   modal=openModal({title:'活动权限与负责人配置',width:1360,body:h('div',{class:'role-workspace'},
   h('div',{class:'role-workspace__summary'},overview,h('div',{class:'role-workspace__add'})),
   scopeWarning(),data.legacyRows?notice(`已保留 ${data.legacyRows} 条旧地区配置；同账号的新角色将替代旧范围。`,{tone:'warning'}):null,
   h('div',{class:'role-workspace__body'},h('section',{class:'role-sidebar','aria-label':'人员分组'},h('div',{class:'role-sidebar__head'},h('h3',{text:'按中心／组织查看'}),search),centreFilter,roster),editor),
   feedback),
  footer:[button({label:'取消',onClick:()=>modal.close()}),add,save]});modal.setCloseGuard(()=>committed||!busy);
  const summaryAdd=button({label:'添加负责人',iconName:'plus',onClick:()=>add.click()});
  summaryAdd.classList.add('role-add-button');
  document.querySelector('.modal:has(.role-workspace) .role-workspace__add')?.replaceWith(summaryAdd);
  syncAccountChoices();
 }catch(error){reportError(error,'活动权限配置暂不可用');}
}
