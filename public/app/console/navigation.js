/** One section map for rail, mobile navigation, shortcuts and legacy routes. */
export const CONSOLE_SECTIONS = Object.freeze([
  { path:'/console/overview', label:'总览', iconName:'gauge', group:'工作台', description:'待办队列、运营概况与最近操作' },
  { path:'/console/feedback', label:'问题反馈', iconName:'inbox', group:'工作台', description:'查看活动平台用户提交的分类问题与建议' },
  { path:'/console/admin', label:'管理员中心', iconName:'user', group:'工作台', description:'我的账号、工作区偏好、系统状态与数据维护' },
  { path:'/console/calendar', label:'活动日历', iconName:'calendar', scope:'events', sharedEntry:true, group:'业务模块', description:'已审批活动的月历与每周安排' },
  { path:'/console/events', label:'活动管理', iconName:'calendar', scope:'events', sharedEntry:true, group:'业务模块', description:'审批发布、名单结果、签到核验与志愿时长' },
  { path:'/console/outreach', label:'宣传管理', iconName:'megaphone', scope:'outreach', group:'业务模块', description:'投稿审核、排期与发布登记' },
  { path:'/console/community', label:'内建管理', iconName:'handshake', scope:'community', group:'业务模块', description:'生日祝福、早安晚安、审核与举报处理' },
  { path:'/console/reimbursements', label:'财务管理', iconName:'file', scope:'finance', group:'业务模块', description:'报销审核、活动终审与打款登记' },
  { path:'/console/materials', label:'物资管理', iconName:'box', scope:'materials', group:'业务模块', description:'借用审批、库存、出库归还与流水' },
  { path:'/console/materials/intake', label:'出入库登记', iconName:'scan', scope:'materials', group:'业务模块', description:'入库出库登记、归还核对与入库申请核对' },
  { path:'/console/materials/rooms', label:'场地借用', iconName:'pin', scope:'materials', group:'业务模块', description:'校内活动室借用与预约安排' },
  { path:'/console/messages', label:'红会留言墙', iconName:'quote', scope:'community', group:'运营支持', description:'留言整理、发布与下架' },
  { path:'/console/gallery', label:'红会照片墙', iconName:'image', group:'运营支持', description:'管理层与服务现场的授权影像' },
  { path:'/console/agent', label:'工作助手', iconName:'clipboard', group:'运营支持', description:'活动筹备、推文创作与美编建议' },
  { path:'/console/audit', label:'操作日志', iconName:'activity', scope:'settings', group:'运营支持', description:'按角色、板块与类型检索全平台操作记录' },
]);
export function consoleSection(pathname) {
  if (pathname === '/console/reimbursements' || pathname.startsWith('/console/reimbursements/')) return CONSOLE_SECTIONS.find(s => s.path === '/console/reimbursements');
  // 出入库登记与场地借用是独立模块，复用物资子路由；必须先于 /console/materials 前缀匹配。
  if (pathname === '/console/materials/intake' || pathname.startsWith('/console/materials/intake/')) return CONSOLE_SECTIONS.find(s => s.path === '/console/materials/intake');
  if (pathname === '/console/materials/rooms' || pathname.startsWith('/console/materials/rooms/')) return CONSOLE_SECTIONS.find(s => s.path === '/console/materials/rooms');
  if (['/console/settings','/console/data'].some(path => pathname === path || pathname.startsWith(path+'/'))) return CONSOLE_SECTIONS.find(s => s.path === '/console/admin');
  if (['/console/volunteers','/console/workflow'].some(path => pathname === path || pathname.startsWith(path+'/'))) return CONSOLE_SECTIONS.find(s=>s.path==='/console/events');
  // v3 S7：宣传展示维护页是「宣传管理」下的子页，导航栏高亮归到宣传管理。
  if (pathname === '/console/showcase' || pathname.startsWith('/console/showcase/')) return CONSOLE_SECTIONS.find(s=>s.path==='/console/outreach');
  return CONSOLE_SECTIONS.find(s => pathname === s.path || pathname.startsWith(s.path+'/')) || null;
}
export function visibleConsoleSections(canAccess) {
  return CONSOLE_SECTIONS.filter(s => s.sharedEntry || !s.scope || canAccess(s.scope));
}
