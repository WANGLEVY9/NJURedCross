/* ==========================================================================
   portal/pages/materials.js
   Task: materials centre hub — entry to borrowing, reimbursement, activity
   rooms and loan returns.
   ========================================================================== */

import { h, icon } from '../../core/dom.js';
import { getSessionState } from '../../core/api.js';
import { button } from '../../ui/primitives.js';
import { plazaHero } from '../plaza-hero.js';
import { MATERIALS_SLIDES } from '../plaza-slides.js';

const MODULES = [
  { title: '物资借用', iconName: 'box', href: '/materials/borrow', description: '急救箱、血压计、展架与活动器材面向校内活动开放借用。', detail: '在线申请 · 审批出库 · 拍照留痕' },
  { title: '物资归还', iconName: 'inbox', href: '/materials/return', description: '选择原借用单，登记实际归还数量，可附照片。管理员核对实物后入账。', detail: '关联借用 · 分次归还 · 核对入账' },
  { title: '财务报销', iconName: 'file', href: '/materials/reimburse', description: '关联活动，填写支出明细并上传凭证。提交后可查看审核进度及补充要求。', detail: '关联活动 · 金额明细 · 凭证上传' },
  { title: '场地借用', iconName: 'door', href: '/materials/rooms', description: '借用校内活动室用于培训、会议与小型活动，同一时段同一场地仅一场有效申请。', detail: '在线预约 · 审批通过 · 占用日历' },
];

export default async function materialsPage() {
  const localPreview = getSessionState().user?.localPreview === true;
  const modules = MODULES.map(item => localPreview && item.href === '/materials/rooms'
    ? { ...item, description: '本地预览暂未开放场地借用。', detail: '暂未开放', disabled: true }
    : item);
  return { title: '物资广场', node: h('div', { class: 'materials-page plaza-page view' },
    h('div', { class: 'plaza-frame' },
      plazaHero({
        label: 'NJU RED CROSS · 物资广场',
        ariaLabel: '物资广场精选',
        slides: MATERIALS_SLIDES,
        copy: { title: '每一件物资，都服务一场公益', motto: '借用 · 归还 · 报销', description: '借用和归还物资、登记活动报销，\n在这里办理活动所需的后勤事务。' },
        actions: [
          button({ label: '申请借用', href: '/materials/borrow', variant: 'primary', iconName: 'plus' }),
          button({ label: '办理报销', href: '/materials/reimburse', variant: 'secondary', iconName: 'file' }),
        ],
      }).node,
      h('section', { class: 'plaza-section', aria: { label: '物资服务' } },
        h('div', { class: 'square-grid' }, ...modules.map((m) =>
          h(m.disabled ? 'div' : 'a', m.disabled
            ? { class: 'square-card square-card--disabled', aria: { disabled: 'true' } }
            : { class: 'square-card', href: m.href },
            h('span', { class: 'square-card__icon' }, icon(m.iconName, 'ico ico--lg')),
            h('h2', { class: 't-h2', text: m.title }),
            h('p', { class: 't-secondary', text: m.description }),
            h('p', { class: 't-caption', text: m.detail }),
            h('span', { class: 'square-card__action' },
              h('span', { text: m.disabled ? '暂未开放' : '进入' }),
              m.disabled ? null : icon('arrowRight', 'ico ico--sm'))))))),
  ) };
}
