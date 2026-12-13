/**
 * audit-labels — human-readable presentation of platform audit entries.
 * The raw log stores machine action codes and opaque object ids; operators
 * need sentences, not implementation detail. Codes map to verbs, objects map
 * to record kinds, and account/session ids are never shown.
 */
const ACTION_LABELS: Record<string, string> = {
  'identity.login': '登录平台',
  'identity.logout': '退出登录',
  'identity.register': '注册账号',
  'identity.verify-email': '验证邮箱',
  'identity.change-password': '修改密码',
  'identity.reset-password': '重置密码',
  'workflow.registry.submit': '提交活动报名',
  'workflow.registry.withdraw': '撤回活动报名',
  'workflow.registrations.batch': '批量处理报名',
  'workflow.registrations.confirm': '确认报名名单',
  'workflow.registrations.reject': '退回报名',
  'workflow.hours.submit': '提交志愿时长',
  'workflow.hours.review': '核对志愿时长',
  'workflow.hours.final': '终审志愿时长',
  'workflow.events.publish': '发布活动',
  'workflow.events.approve': '审批活动',
  'workflow.events.update': '更新活动',
  'materials.borrow.request': '申请物资借用',
  'materials.borrow.approve': '审批物资借用',
  'materials.return.record': '登记物资归还',
  'materials.return.verify': '核对物资归还',
  'materials.stock.adjust': '调整库存',
  'materials.intake.record': '出入库登记',
  'outreach.submission.review': '审核投稿',
  'outreach.submission.submit': '提交投稿',
  'outreach.publication.schedule': '排期发布',
  'outreach.publication.result': '登记发布结果',
  'outreach.media.review': '审核影像',
  'outreach.task.claim': '认领宣传任务',
  'community.blessing.submit': '提交生日祝福',
  'community.blessing.review': '审核生日祝福',
  'community.morning.review': '审核早安名片',
  'community.message.review': '审核留言',
  'community.report.resolve': '处理举报',
  'finance.reimbursement.review': '审核报销',
  'finance.reimbursement.final': '终审报销',
  'finance.reimbursement.pay': '登记打款',
  'admin.account.update': '更新账号',
  'admin.settings.update': '更新系统设置',
  'feedback.resolve': '解决用户反馈',
  'feedback.reopen': '恢复用户反馈',
};

const BOARD_LABELS: Record<string, string> = {
  '账号与登录': '账号',
  '活动工作流': '活动',
  '物资': '物资',
  '宣传': '宣传',
  '内建': '内建',
  '财务': '财务',
  '系统': '系统',
};

const PREFIX_LABELS: Array<[string, string]> = [
  ['identity.', '账号操作'],
  ['workflow.hours.', '志愿时长操作'],
  ['workflow.registrations.', '报名处理'],
  ['workflow.registry.', '活动报名'],
  ['workflow.', '活动管理操作'],
  ['materials.', '物资管理操作'],
  ['outreach.', '宣传管理操作'],
  ['community.', '内建管理操作'],
  ['finance.', '财务操作'],
  ['reimbursements.', '财务操作'],
  ['admin.', '系统管理操作'],
  ['feedback.', '反馈处理'],
];

/** A verb phrase for the action; never returns the raw code. */
export function actionLabel(action: string, board = ''): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  for (const [prefix, label] of PREFIX_LABELS) if (action.startsWith(prefix)) return label;
  const boardName = BOARD_LABELS[board] || board;
  return boardName ? `${boardName}操作` : '平台操作';
}

/**
 * A readable object phrase. Opaque ids (account codes, row hashes) are dropped
 * entirely; the record kind is derived from the action family instead.
 */
export function targetLabel(action: string, target: string | undefined, board = ''): string {
  if (action === 'identity.login' || action === 'identity.logout') return '平台会话';
  if (action.startsWith('workflow.registry.')) return '活动报名记录';
  if (action.startsWith('workflow.registrations.')) return '报名记录';
  if (action.startsWith('workflow.hours.')) return '志愿时长记录';
  if (action.startsWith('workflow.')) return '活动';
  if (action.startsWith('materials.')) return '物资单据';
  if (action.startsWith('outreach.')) return '宣传内容';
  if (action.startsWith('community.')) return '内建内容';
  if (action.startsWith('finance.') || action.startsWith('reimbursements.')) return '报销单';
  if (action.startsWith('feedback.')) return '用户反馈';
  const boardName = BOARD_LABELS[board] || board;
  return boardName ? `${boardName}记录` : '平台记录';
}

export function boardLabel(board: string): string {
  return BOARD_LABELS[board] || board || '平台';
}