/** Derive the displayed conclusion and next step together from the same state. */
export function registrationOutcome(row){
 if(['候补','已候补','候补中'].includes(row.status))return {label:'候补中',next:'请等待递补通知，留意报名邮箱。'};
 if(['已确认','已签到'].includes(row.status))return {label:'报名成功',next:'请按活动安排参加，时长审核进度会在此更新。'};
 if(row.status==='未入选'||row.result==='报名失败')return {label:'报名未通过',next:'本次未通过，可查看原因或选择其他活动。'};
 if(['已请假','已取消'].includes(row.status))return {label:row.status,next:'本次参与已取消。'};
 return {label:row.result||row.status||'处理中',next:'报名结果处理中，请留意后续通知。'};
}
