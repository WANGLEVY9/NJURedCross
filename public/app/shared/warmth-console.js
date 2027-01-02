/**
 * 管理端「温暖连接」两条分支共用的纯字典与投稿视图推导。
 *
 * console 文案与公众端不同（morning 在这里是「早安晚安」，公众端是「早安晚安同行」），
 * 所以不与 portal/warmth-options.js 合并。
 */

export const PROGRAM_LABEL = { birthday: '生日祝福', morning: '早安晚安' };
export const FREQUENCY_LABEL = { once: '只参加一次', weekly: '按周期接收' };

/** 仍然生效的登记状态（与公众端 isActiveEnrollmentStatus 一致）。 */
export const ACTIVE_ENROLLMENT_STATUSES = ['待人工确认', '已确认'];

/** Review-queue order: items that still need a human decision come first, closed ones sink. */
export const SUBMISSION_REVIEW_ORDER = { 待审核: 0, 需修改: 1, 已拒绝: 2 };
export function submissionReviewRank(status) {
  return SUBMISSION_REVIEW_ORDER[status] ?? 4;
}

/** 每份稿件只能落在一个视图：按状态唯一映射；未识别的历史状态归入「待处理」。 */
export const SUBMISSION_VIEW_BY_STATUS = { 待审核: 'active', 需修改: 'revision', 已通过: 'approved', 已拒绝: 'rejected' };
export function submissionViewOf(row) {
  return SUBMISSION_VIEW_BY_STATUS[String(row?.status || '')] || 'active';
}
export const SUBMISSION_STATS_FIELD_BY_VIEW = {
  active: 'pending',
  revision: 'returned',
  approved: 'approved',
  rejected: 'rejected',
};
export function adjustSubmissionStats(stats, previousStatus, nextStatus) {
  const next = { ...(stats || {}) };
  const previousField = SUBMISSION_STATS_FIELD_BY_VIEW[SUBMISSION_VIEW_BY_STATUS[previousStatus]];
  const nextField = SUBMISSION_STATS_FIELD_BY_VIEW[SUBMISSION_VIEW_BY_STATUS[nextStatus]];
  if (previousField) next[previousField] = Math.max(0, Number(next[previousField] || 0) - 1);
  if (nextField) next[nextField] = Number(next[nextField] || 0) + 1;
  return next;
}

/** A search narrows bulk review across all matching pages, including an empty result. */
export function reviewSelection(rows, selectedIds) {
  const eligible = rows.filter(row => row.status === '待审核');
  const selected = new Set(eligible.map(row => row.id).filter(id => selectedIds.has(id)));
  return { eligible, selected };
}