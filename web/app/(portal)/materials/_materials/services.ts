/**
 * The four service entries of the materials hub, verbatim from
 * public/app/portal/pages/materials-preview.js:12-17.
 *
 * This is a hub, not a directory: the native page issues no request at all
 * (materials-preview.js:19 takes no context and never touches publicApi), so
 * these are compile-time constants. There is nothing to filter, paginate or
 * put in the URL — the only client state on the route is the hero's current
 * frame, which native deliberately keeps out of the query string.
 *
 * `场地借用` stays disabled even though `/materials/rooms` is reachable: the
 * native disabled branch never emits the href (materials-preview.js:34-35).
 * That is a product decision, not a defect to repair.
 */
import { shellIcon } from '@/components/shell/icons';
import type { LucideIcon } from 'lucide-react';

export interface ServiceModule {
  title: string;
  iconName: string;
  href: string;
  description: string;
  detail: string;
  disabled?: boolean;
}

export const SERVICE_MODULES: readonly ServiceModule[] = [
  {
    title: '物资借用',
    iconName: 'box',
    href: '/materials/borrow',
    description: '急救箱、血压计、展架与活动器材面向校内活动开放借用。',
    detail: '在线申请 · 审批出库 · 拍照留痕',
  },
  {
    title: '物资归还',
    iconName: 'inbox',
    href: '/materials/return',
    description: '选择原借用单，登记实际归还数量，可附照片。管理员核对实物后入账。',
    detail: '关联借用 · 分次归还 · 核对入账',
  },
  {
    title: '财务报销',
    iconName: 'file',
    href: '/materials/reimburse',
    description: '关联活动，填写支出明细并上传凭证。提交后可查看审核进度及补充要求。',
    detail: '关联活动 · 金额明细 · 凭证上传',
  },
  {
    title: '场地借用',
    iconName: 'door',
    href: '/materials/rooms',
    description: '场地借用暂未开放，后续统一接入预约与使用登记。',
    detail: '暂未开放',
    disabled: true,
  },
];

export interface ServiceCard extends ServiceModule {
  Icon: LucideIcon;
  Arrow: LucideIcon;
  action: string;
}

/** Resolve the native stroke glyphs once per card; `shellIcon` caches by name. */
export function deriveServiceCards(modules: readonly ServiceModule[] = SERVICE_MODULES): ServiceCard[] {
  const Arrow = shellIcon('arrowRight');
  return modules.map((module) => ({
    ...module,
    Icon: shellIcon(module.iconName),
    Arrow,
    action: module.disabled ? '暂未开放' : '进入',
  }));
}