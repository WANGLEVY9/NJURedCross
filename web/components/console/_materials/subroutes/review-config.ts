/**
 * 归还核对 / 入库申请核对的两份配置（S3 独占）—— spec §3.5
 *
 * 两页结构同构，共享 `review-queue.tsx` 一个组件；字符串逐字照抄
 * materials-return-review.js（MR）与 materials-inbound-review.js（MB）。
 * 冻结的 api.ts 动词直接复用，root 切换由 managementRoot() 负责。
 */
import type { ReactNode } from 'react';
import {
  inbound,
  returns,
  reviewInbound,
  reviewReturn,
  type MaterialsReviewRecord,
  type ReviewQueuePayload,
  type ReviewResultPayload,
} from '../api';
import { REVIEW_STATUS_LABELS } from './review-model';

export interface ReviewConfig {
  variant: 'returns' | 'inbound';
  load: () => Promise<ReviewQueuePayload>;
  submit: (id: string, body: Record<string, unknown>) => Promise<ReviewResultPayload>;
  filterLabel: string;
  filterName: string;
  refreshLabel: string;
  pendingAction: string;
  subtitle: (record: MaterialsReviewRecord) => string;
  emptyTitle: string;
  emptyDescription: string;
  drawerTitle: (record: MaterialsReviewRecord) => string;
  approveLabel: (record: MaterialsReviewRecord) => string;
  rejectLabel: string;
  checkboxLabel: string;
  noteName: string;
  noteHint: string;
  reasonError: string;
  details: (record: MaterialsReviewRecord) => [string, ReactNode][];
  photo: boolean;
  syncNotice: string | null;
  approveConfirm: { title: string; label: string };
  retryConfirm: { title: string; description: string; label: string } | null;
  head: { label: string; title: string; description: string; actionLabel: string; actionHref: string };
}

const returnLabels = REVIEW_STATUS_LABELS.returns;
const inboundLabels = REVIEW_STATUS_LABELS.inbound;

/** MR:9-60 */
export const RETURNS_REVIEW: ReviewConfig = {
  variant: 'returns',
  load: () => returns(),
  submit: (id, body) => reviewReturn(id, body),
  filterLabel: '归还状态',
  filterName: 'returnReviewStatus',
  refreshLabel: '刷新归还',
  pendingAction: '核对归还',
  subtitle: (record) => `原借用单 ${record.applicationCode || '无'}`,
  emptyTitle: '当前没有此状态的归还登记',
  emptyDescription: '用户提交的归还会进入此处；核对实物后，按原借用单计入共用台账。',
  drawerTitle: (record) => `归还核对 · ${record.code}`,
  approveLabel: (record) => (record.syncPending ? '重试归还状态同步' : '核对通过并入账'),
  rejectLabel: '退回登记',
  checkboxLabel: '已核对归还实物、数量与完好情况',
  noteName: 'returnReviewNote',
  noteHint: '数量或实物不一致时，请说明原因并退回。',
  reasonError: '请说明退回原因',
  details: (record) => [
    ['物资', record.name],
    ['类别码', record.assetCode],
    ['本次归还', `${record.quantity} ${record.unit}`],
    ['原借用单', record.applicationCode || '无'],
    ['归还说明', record.note || '无'],
    ['状态', record.syncPending ? '已记账，状态待同步' : returnLabels[record.status]],
    ['核对意见', record.reviewNote || '无'],
    ['流水编号', record.flowId || '待登记'],
  ],
  photo: true,
  syncNotice: '归还已计入库存，重试只补齐借用单状态，不会再次增加库存。',
  approveConfirm: { title: '确认核对通过并入账？', label: '确认入账' },
  retryConfirm: {
    title: '确认重试归还状态同步？',
    description: '归还已计入库存，重试只补齐借用单状态，不会再次增加库存。',
    label: '确认恢复同步',
  },
  head: {
    label: '出入库登记',
    title: '归还核对',
    description: '核对用户交回的实物与照片，确认后更新库存和原借用单的待还数量。',
    actionLabel: '返回出入库登记',
    actionHref: '/console/materials/intake',
  },
};

/** MB:9-57；reject 的 disabled 守卫按 D2 补齐（原生缺失，是 bug）。 */
export const INBOUND_REVIEW: ReviewConfig = {
  variant: 'inbound',
  load: () => inbound(),
  submit: (id, body) => reviewInbound(id, body),
  filterLabel: '登记状态',
  filterName: 'inboundReviewStatus',
  refreshLabel: '刷新登记',
  pendingAction: '核对入库',
  subtitle: (record) => `${record.source || '未填写'} · ${record.location || '未填写'}`,
  emptyTitle: '当前没有此状态的登记',
  emptyDescription: '保留此前的入库待核对记录，采购与捐赠现由管理员在出入库入口登记，核对通过后写入共用台账。',
  drawerTitle: (record) => `入库登记 · ${record.code}`,
  approveLabel: () => '核对通过并入库',
  rejectLabel: '拒绝登记',
  checkboxLabel: '已核对实物、件数与存放位置',
  noteName: 'inboundReviewNote',
  noteHint: '拒绝时须说明原因。',
  reasonError: '请说明拒绝原因',
  details: (record) => [
    ['物资', record.name],
    ['类别码', record.assetCode],
    ['件数', `${record.quantity} ${record.unit}`],
    ['来源', record.source || '未填写'],
    ['存放位置', record.location || '未填写'],
    ['登记说明', record.note || '无'],
    ['状态', inboundLabels[record.status]],
    ['核对意见', record.reviewNote || '无'],
    ['流水编号', record.flowId || '待登记'],
  ],
  photo: false,
  syncNotice: null,
  approveConfirm: { title: '确认核对通过并入库？', label: '确认入库' },
  retryConfirm: null,
  head: {
    label: '物资管理',
    title: '入库申请核对',
    description: '处理此前保留的入库待核对记录；新的采购与捐赠请使用扫码出入库入口。',
    actionLabel: '扫码出入库',
    actionHref: '/console/materials/intake',
  },
};