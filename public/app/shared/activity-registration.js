/** Derived capacity substate; it never changes the workflow phase. */
import {activityRegistrationLimit} from './activity-capacity.js';

export const REGISTRATION_STATUS_ITEMS=[
  {value:'',label:'全部状态'},
  {value:'待筛选',label:'待判定'},
  {value:'已确认',label:'报名成功'},
  {value:'未入选',label:'报名失败'},
  {value:'已请假',label:'已请假'},
  {value:'已取消',label:'已取消'},
  {value:'已撤回',label:'已撤回'},
  {value:'leave-pending',label:'请假待审批'},
];

// 已取消、已撤回的记录保留在名单里，已经没有成功或失败的判定入口。
// 未识别状态及未决请假仍需核对，不能自动略过。
export function blocksRegistrationCutoff(row){
  return row?.['请假状态']==='待审批'||!['已确认','已签到','未入选','已请假','已撤回','已取消'].includes(row?.['报名状态']);
}

export function registrationCapacity(event,registrations=[]){
  let config;try{config=JSON.parse(event?.['报名页配置']||'{}');}catch{return {full:false,occupied:0,capacity:0};}
  const capacity=Number(event?.['容量']);
  const ids=new Set([event?.['活动ID'],...(config.sourceActivityIds||[])]);
  const occupied=Number(config.sourceOccupied||0)+registrations.filter(row=>ids.has(row['活动ID'])&&['待筛选','已确认','已签到'].includes(row['报名状态'])).length;
  const limit=activityRegistrationLimit(event,config);
  return {capacity,occupied,full:event?.['状态']==='报名中'&&Number.isFinite(limit)&&limit>0&&occupied>=limit};
}
