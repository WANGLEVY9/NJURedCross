/**
 * Row identity and tab vocabulary shared by the finance workspace, the activity
 * summary and the ledger. Kept free of DOM so the three screens cannot drift on
 * how a row is keyed or which tabs exist.
 */
/** Use the workflow returned by /config before requesting a restricted list.
 * Server-side reviewer checks remain authoritative, including after role changes. */
export function financeAccessNotice(config, area = 'review') {
  if (config.available === false) return config.message || '财务报销尚未正式开放，请联系财务负责人。';
  const { workflow } = config;
  if (area === 'ledger' && !workflow?.ledger) return '报销台账暂不可用，请返回审核页面查看记录。';
  const permissions = workflow?.permissions ?? [];
  if (!permissions.length) return '当前账号暂无财务审核权限。如需处理报销，请联系财务负责人。';
  if (area === 'summary' && workflow.financeWorkspace && !permissions.some(value => ['final', 'view'].includes(value))) {
    return '活动终审资料面向终审与财务查看账号开放。';
  }
  return '';
}

/** Only a rejected admission proves that a 503 did not reach the write.
 * A lost response after dispatch still requires a read-back. */
export function reimbursementWriteState(error) {
  const status = Number(error?.status);
  if (status === 503 && ['write_lock_timeout', 'write_lock_busy'].includes(error?.code)) return 'not-started';
  return status >= 400 && status < 500 ? 'rejected' : 'uncertain';
}

export function reimbursementReviewFailureTitle(error) {
  const state = reimbursementWriteState(error);
  if (state === 'not-started') return '审核尚未开始';
  if (state === 'uncertain') return '审核结果待核对';
  return '审核未完成';
}

export const FINANCE_TABS = Object.freeze([
  ['items', '全部条目'],
  ['activities', '活动终审'],
  ['payments', '待打款'],
  ['records', '报销单记录'],
].map(([value, label]) => Object.freeze({ value, label })));

export const financeSelection = row => ({ requestId: row.requestId, itemId: row.itemId, revision: row.revision, stateVersion: row.stateVersion });
export const financeRowKey = row => JSON.stringify([row.requestId, row.itemId]);