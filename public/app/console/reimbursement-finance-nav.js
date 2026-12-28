import { h } from '../core/dom.js';
import { FINANCE_TABS } from '../shared/reimbursement-finance-contract.js';
export { FINANCE_TABS, financeSelection, financeRowKey } from '../shared/reimbursement-finance-contract.js';
export function financeNavigation(active) {
  return h('nav', { class: 'finance-tabs', aria: { label: '终审财务工作台' } }, ...FINANCE_TABS.map(({ value: key, label }) => h('a', {
    href: `/console/reimbursements?view=${key}`, class: `finance-tabs__tab${key === active ? ' is-active' : ''}`,
    ...(key === active ? { 'aria-current': 'page' } : {}), text: label,
  })));
}
export const financeTable = (labels, body) => h('div', { class: 'finance-table-scroll', tabindex: 0, aria: { label: '报销条目表，可横向滚动查看' } },
  h('table', { class: 'finance-table' }, h('thead', {}, h('tr', {}, ...labels.map(label => h('th', { scope: 'col', text: label })))), h('tbody', {}, ...body)));
