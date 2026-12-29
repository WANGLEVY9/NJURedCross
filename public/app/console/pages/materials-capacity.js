/* ==========================================================================
   console/pages/materials-capacity.js — read-only base capacity report (E9).
   Only the relevant table names and aggregate counts are read.
   ========================================================================== */

import { h } from '../../core/dom.js';
import { consoleApi } from '../../core/api.js';
import { dataTable } from '../../ui/table.js';
import { asyncRegion, reloadAction } from '../lib.js';
import { pageHead, metric, metricRow, badge, notice, emptyState } from '../../ui/primitives.js';
import { materialServices } from '../../shared/material-services.js';
import * as fmt from '../../core/format.js';

export default async function materialsCapacityPage() {
  const region = asyncRegion({
    errorTitle: '容量报表无法加载',
    load: () => consoleApi.materials.capacity(),
    render: (payload) => {
      const tables = payload.tables || [];
      const top5 = payload.top5 || [];
      const summary = metricRow([
        metric({ label: '数据表', value: payload.totalTables, unit: '张', animate: false }),
        metric({ label: '已统计', value: payload.measuredTables, unit: '张', animate: false }),
        metric({ label: '已统计行数', value: payload.totalRows == null ? '—' : fmt.int(payload.totalRows), unit: '行', animate: false }),
      ], { columns: 3 });
      const topPanel = h('section', { class: 'panel panel--raised stack-4' },
        h('h2', { class: 't-h4', text: '行数最多的 5 张表' }),
        top5.length
          ? h('div', { class: 'stack-2' }, ...top5.map((table, index) => h('div', { class: 'row-3 row-wrap' },
            h('span', { class: 't-caption t-faint', text: String(index + 1) }),
            h('span', { class: 't-secondary t-strong', text: table.table }),
            h('span', { class: 'spacer' }),
            h('b', { class: 't-num', text: fmt.int(table.rows) }),
            h('span', { class: 't-caption', text: '行' }))))
          : emptyState({ iconName: 'table', title: '暂无可用统计', description: '请核对业务表配置和读取权限。' }));
      const table = dataTable({
        columns: [
          { key: 'table', label: '数据表', strong: true },
          { key: 'rows', label: '行数', align: 'right', render: (row) => h('span', { text: row.rows == null ? '—' : fmt.int(row.rows) }) },
          { key: 'state', label: '状态', sortable: false, render: (row) => row.readable ? badge('已统计', { tone: 'success' }) : badge('无法读取', { tone: 'warning' }) },
        ],
        rows: tables,
        getKey: (row) => row.table,
        searchPlaceholder: '搜索数据表',
        searchKeys: ['table'],
        countLabel: (n) => `${n} / ${tables.length} 张表`,
        initialSort: { key: 'rows', direction: 'desc' },
      });
      return [summary, topPanel, h('section', { class: 'panel panel--raised stack-4' },
        h('h2', { class: 't-h4', text: '物资与场地数据表' }),
        table,
        notice('仅汇总成功读取的业务表。已归档流水仍占用原表行数，备份表单独统计。', { tone: 'neutral', title: '统计范围' }))];
    },
  });

  return {
    title: '容量报表',
    crumb: '容量报表',
    node: h('div', { class: 'view wspad wspad--wide material-management-page' },
      materialServices('loan', { console: true }),
      pageHead({
        label: '物资中心',
        title: '容量报表',
        description: '查看物资与场地各表的记录数，了解流水和备份的增长情况。',
        actions: [reloadAction(region, '刷新报表')],
      }),
      region),
  };
}
