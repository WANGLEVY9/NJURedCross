/**
 * 归还 / 入库核对队列的状态词表（S3 独占）
 *
 * 记录与 payload 形状由 `../api` 单源持有（MaterialsReviewRecord /
 * ReviewQueuePayload / ReviewResultPayload），这里只保留域内的中文标签。
 */
import type { MaterialsReviewRecord } from '../api';

export type ReviewStatus = MaterialsReviewRecord['status'];

export const REVIEW_STATUS_LABELS: Record<'returns' | 'inbound', Record<ReviewStatus, string>> = {
  returns: { pending: '待核对', approved: '已归还入账', rejected: '已退回' },
  inbound: { pending: '待核对', approved: '已入库', rejected: '已拒绝' },
};