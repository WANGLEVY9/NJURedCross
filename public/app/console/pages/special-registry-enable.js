import {h} from '../../core/dom.js';
import {request} from '../../core/api.js';
import {navigate} from '../../core/router.js';
import {button,field,notice} from '../../ui/primitives.js';
import {openModal} from '../../ui/overlay.js';
import {reportError} from '../../core/toast.js';
import {DUTY_CAPACITY,DUTY_CAPACITY_OPTIONS} from '../../shared/special-activity.js';

export function openRegistryEnable(){
 const type=field({label:'登记项目',options:[{value:'province-service',label:'省血液献血车'},{value:'component-donation',label:'成分献血'}]}),capacity=field({label:'省血液献血车每日名额',type:'number',min:1,max:100000,step:1,required:true,value:'4'});
 let modal,busy=false;
 const enable=button({label:'启用并开始登记',variant:'primary',onClick:async()=>{
  if(busy||type.control.value==='province-service'&&!capacity.control.reportValidity())return;
  busy=true;enable.disabled=true;
  try{
   const {result}=await request('/api/volunteer/workflow/special-registries',{method:'POST',body:{v:1,type:type.control.value,...(type.control.value==='province-service'?{dailyCapacity:Number(capacity.control.value)}:{})}});
   busy=false;await modal.close();await navigate('/console/events?event='+encodeURIComponent(result.id));
  }catch(error){reportError(error,'启用结果需核对');}finally{busy=false;enable.disabled=false;}
 }});
 type.control.addEventListener('change',()=>{capacity.hidden=type.control.value!=='province-service';});
 modal=openModal({title:'启用长期登记项目',body:h('div',{class:'stack-3'},notice('项目沿用排班专项权限，不设自动结束时间；可手动结束。重复启用会打开原项目，不会复制记录。',{tone:'neutral'}),type,capacity),footer:[button({label:'取消',onClick:()=>modal.close()}),enable]});
 modal.setCloseGuard(()=>!busy);
}

export async function openRecurringDuty(){
 try{
  const url='/api/volunteer/workflow/recurring-duty',data=(await request(url,{fresh:true})).result;
  let modal,busy=false;
  const mode=field({label:'开放周次方式',value:data.mode||'rolling',options:[{value:'rolling',label:'自动延续本周及后两周'},{value:'manual',label:'手动选择开放周次'}]});
  const available=Array.isArray(data.availableCapacity)?data.availableCapacity:DUTY_CAPACITY_OPTIONS;
  const capacity=field({label:'每班名额',options:available.map(value=>({value:String(value),label:`${value} 人`})),value:String(data.capacity||DUTY_CAPACITY)});
  const capacityNote=h('p',{class:'t-caption'});
  const updateCapacityNote=()=>{capacityNote.textContent=`这是未单独设置班次的默认名额。保存后只调整未截止、尚无签到或时长、也未被单独改过名额的班次；已有报名不会被删除，逐班名额见下方。`;};
  capacity.control.addEventListener('change',updateCapacityNote);updateCapacityNote();
  const rollingWeeks=Array.from({length:3},(_,i)=>new Date(Date.parse(data.currentWeek+'T00:00:00Z')+i*7*86400000).toISOString().slice(0,10));
  const selected=new Set((data.mode==='manual'?data.weeks||[]:rollingWeeks).filter(week=>week>=data.currentWeek));
  const candidates=[...new Set([...Array.from({length:12},(_,i)=>new Date(Date.parse(data.currentWeek+'T00:00:00Z')+i*7*86400000).toISOString().slice(0,10)),...selected])].sort();
  const choices=h('div',{class:'stack-2'},...candidates.map(week=>h('label',{class:'row-2'},h('input',{type:'checkbox',checked:selected.has(week),on:{change:e=>e.target.checked?selected.add(week):selected.delete(week)}}),h('span',{text:week+' 起的一周'}))));
  const show=()=>{choices.hidden=mode.control.value!=='manual';};mode.control.addEventListener('change',show);show();
  // Per-slot grid. The server returns the real shifts with bookings, because a client-side
  // reconstruction would miss legacy weeks and could offer a slot that can no longer change.
  const shifts=Array.isArray(data.shifts)?data.shifts:[],inputs=new Map(),shiftSection=h('div',{class:'stack-3'});
  const globalCapacity=()=>{const value=Number(capacity.control.value);return DUTY_CAPACITY_OPTIONS.includes(value)?value:DUTY_CAPACITY;};
  const shiftCell=shift=>{
   if(!shift)return h('td',{text:'—'});
   if(!shift.editable)return h('td',{},h('div',{class:'stack-1'},h('span',{text:`${shift.capacity??'—'} 人`}),h('span',{class:'t-caption',text:shift.reason||'不可调整'})));
   const global=globalCapacity(),current=shift.capacity===global?'':String(shift.capacity);
   // Same select control as the rest of the console: native values, custom popup, keyboard support.
   const control=field({name:`${shift.date} ${shift.slot} 名额`,value:current,options:[{value:'',label:`跟随全局（${global} 人）`},{value:'1',label:'1 人'},{value:'2',label:'2 人'}]});
   inputs.set(shift.id,control.control);
   return h('td',{},h('div',{class:'stack-1'},control,h('span',{class:'t-caption',text:`已报 ${shift.occupied}/${shift.capacity} 人`})));
  };
  const renderShifts=()=>{
   inputs.clear();
   if(!shifts.length){shiftSection.replaceChildren(notice('当前没有可调整的班次。',{tone:'neutral'}));return;}
   const weeks=[...new Set(shifts.map(shift=>shift.week))].sort();
   shiftSection.replaceChildren(
    h('div',{class:'stack-1'},h('h4',{text:'逐班名额'}),h('p',{class:'t-caption',text:'未单独设置时跟随上方「每班名额」；已满员、已过报名截止或已进入审核的班次保持原名额。'})),
    ...weeks.map(week=>{
     const days=[...new Set(shifts.filter(shift=>shift.week===week).map(shift=>shift.date))].sort();
     return h('div',{class:'stack-1'},h('p',{class:'t-secondary',text:`${week} 起的一周`}),h('div',{class:'activity-registration-table'},h('table',{class:'table'},
      h('thead',{},h('tr',{},h('th',{text:'日期'}),h('th',{text:'上午 09:00–12:00'}),h('th',{text:'下午 14:00–17:00'}))),
      h('tbody',{},...days.map(date=>h('tr',{},h('td',{text:date}),shiftCell(shifts.find(shift=>shift.id===`DUTY-${date}-09`)),shiftCell(shifts.find(shift=>shift.id===`DUTY-${date}-14`))))))));
    }));
  };
  renderShifts();
  const scheduleNote=h('p');
  const syncScheduleNote=()=>{scheduleNote.textContent=`周一至周五，09:00–12:00、14:00–17:00，每班${globalCapacity()}人。报名提前24小时截止；默认交通/培训/服务时长为1/1/3小时。`;};
  syncScheduleNote();
  // Labels only; a selected "follow" option stays "follow" when the default changes.
  capacity.control.addEventListener('change',()=>{const global=globalCapacity();for(const control of inputs.values())control.options[0].textContent=`跟随全局（${global} 人）`;syncScheduleNote();});
  // Slots the grid cannot edit keep their current size, otherwise the server would reject
  // the whole save once the default shrinks below their existing bookings.
  const collectOverrides=()=>{
   const global=globalCapacity(),out={};
   for(const shift of shifts){
    const control=inputs.get(shift.id);
    if(control){const picked=control.value;if(picked&&Number(picked)!==global)out[shift.id]=Number(picked);}
    else if(Number.isFinite(shift.capacity)&&shift.capacity!==global)out[shift.id]=shift.capacity;
   }
   return out;
  };
  const send=enabled=>request(url,{method:'POST',body:{enabled,mode:mode.control.value,weeks:[...selected].sort(),capacity:globalCapacity(),capacityVersion:2,overrides:collectOverrides()}});
  const saveWeeks=button({label:'保存开放周次',onClick:async()=>{
   if(busy)return;busy=true;saveWeeks.disabled=true;toggle.disabled=true;
   try{await send(data.enabled);busy=false;await modal.close();await navigate('/console/events');}
   catch(error){reportError(error,'开放周次保存失败');}finally{busy=false;saveWeeks.disabled=false;toggle.disabled=false;}
  }});
  const toggle=button({label:data.enabled?'暂停新报名':'启用常态排班',variant:'primary',onClick:async()=>{
   if(busy)return;busy=true;toggle.disabled=true;
   try{await send(!data.enabled);busy=false;await modal.close();await navigate('/console/events');}
   catch(error){reportError(error,'值班开关保存结果需核对');}finally{busy=false;toggle.disabled=false;}
  }});
  modal=openModal({title:'省红会组宣部值班',width:620,body:h('div',{class:'stack-3'},notice(data.enabled?'常态排班已启用':'常态排班未启用',{tone:'neutral'}),scheduleNote,capacity,capacityNote,mode,choices,shiftSection,h('p',{class:'t-caption',text:'自动模式持续开放三周；手动模式只开放勾选周次，不自动增加。取消勾选只关闭新报名，保留已有报名、签到和时长。暂停期间保存设置不会启用报名。'})),footer:[button({label:'取消',onClick:()=>modal.close()}),saveWeeks,toggle]});modal.setCloseGuard(()=>!busy);
 }catch(error){reportError(error,'值班配置读取失败');}
}
