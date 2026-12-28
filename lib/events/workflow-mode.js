/** Explicitly bind workflow writes to one verified environment. */
export const PRODUCTION_VOLUNTEER_BASE = 'cc304b1d-a726-4f92-a9be-a6ffcaa54038';
export const TEST_WORKFLOW_BASE = '6be54741-fbd0-4e16-9c66-cda281a5d899';
export function workflowMode(env) {
 const mode=env.PLATFORM_WORKFLOW_MODE || (env.PLATFORM_TEST_WORKFLOW==='true'?'test':'disabled');
 const expected=mode==='production'?PRODUCTION_VOLUNTEER_BASE:mode==='test'?TEST_WORKFLOW_BASE:null;
 if(!expected||env.SEATABLE_VOLUNTEER_BASE_UUID!==expected)throw Object.assign(new Error('活动数据源配置不匹配'),{statusCode:503,code:'workflow_disabled'});
 return {mode,expected,bloodSourceTable:env.SEATABLE_BLOOD_SOURCE_TABLE?.trim()||(mode==='production'?'市献血车汇总':'市血液献血车排班表（汇总底表）')};
}
/**
 * 「报名通知」表名随绑定的志愿库而变：生产 Base 叫「活动报名通知」，
 * 测试 Base 叫「报名通知」。硬编码测试库的名字会让生产端整条读取落空。
 * 显式配置优先；数据源未绑定（disabled）时退回兼容旧名，由调用方决定是否容错。
 */
export function volunteerNoticeTable(env) {
 const configured=(env.SEATABLE_VOLUNTEER_NOTICE_TABLE||'').trim();
 if(configured)return configured;
 try {
  return workflowMode(env).mode==='production'?'活动报名通知':'报名通知';
 } catch {
  return '报名通知';
 }
}
