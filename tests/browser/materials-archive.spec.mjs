import { test, expect } from '@playwright/test';
import { materialProductionServer } from '../helpers/material-production-server.js';
import {
  MATERIAL_FLOW_ARCHIVE_TABLE as backups, MATERIAL_FLOW_ARCHIVE_COLUMNS as columns,
  MATERIAL_FLOW_ARCHIVE_COLUMN as state, MATERIAL_FLOW_ARCHIVE_STATUS as status,
  MATERIAL_FLOWS_TABLE as flows,
} from '../../lib/materials/archive-schema.js';

async function ledger() {
  const host = await materialProductionServer();
  host.state.role = 'manager';
  host.metadata.tables.find(t => t.name === flows).columns.push({ name: state, type: 'text' });
  host.metadata.tables.push({ name: backups, columns: Object.entries(columns).map(([name, type]) => ({ name, type })) });
  host.data[backups] = [];
  const row = { _id: 'entry-archive', 资产编码: 'NJU-RC-synthetic-kit', 物资名称: '合成归档样品', 操作类型: '入库',
    操作时间: '2020-01-02', 操作前数量: 5, 操作后数量: 6, 数量: 1 };
  host.data[flows] = [row];
  return { host, row };
}

test('an edited preview is invalidated, then a verified archive can be found and restored', async ({ page }) => {
  const { host, row } = await ledger();
  try {
    await page.goto(host.origin + '/console/materials?tab=flows');
    await page.getByRole('button', { name: '归档清理' }).click();
    const dialog = page.getByRole('dialog', { name: '归档旧流水' });
    const date = dialog.locator('[name=before]'), confirm = dialog.locator('[name=confirm]');
    const preview = dialog.getByRole('button', { name: '预览归档范围' });
    const submit = dialog.getByRole('button', { name: '确认归档' });
    await expect(submit).toBeDisabled();
    await date.fill('2020-02-01');
    await preview.click();
    await expect(dialog.getByText(/本次将归档.*1 条/)).toBeVisible();
    await confirm.fill('ARCHIVE-MATERIAL-FLOWS');
    await date.fill('2020-03-01');
    await expect(submit).toBeDisabled();
    await expect(confirm).toHaveValue('');
    await preview.click();
    await expect(submit).toBeEnabled();
    row.数量 = 2;
    await confirm.fill('ARCHIVE-MATERIAL-FLOWS');
    await submit.click();
    await expect(dialog.getByText(/重新预览/)).toBeVisible();
    await expect(submit).toBeDisabled();
    expect(host.writes).toHaveLength(0);
    await preview.click();
    await expect(submit).toBeEnabled();
    await confirm.fill('ARCHIVE-MATERIAL-FLOWS');
    await submit.click();
    await expect(dialog).toHaveCount(0);
    expect(row[state]).toBe(status.ARCHIVED);
    expect(host.data[backups]).toHaveLength(1);
    const record = page.locator('tr[data-row-key="entry-archive"]');
    await expect(record).toHaveCount(0);
    await page.locator('select[name=includeArchived]').selectOption('true');
    await page.getByRole('button', { name: '查询流水' }).click();
    await expect(record).toContainText('已归档');
    await record.getByText('合成归档样品').click();
    await page.getByRole('button', { name: '恢复归档' }).click();
    await expect.poll(() => row[state]).toBe(status.ACTIVE);
    expect(row.数量).toBe(2);
    expect(host.data[backups]).toHaveLength(1);
  } finally { await host.close(); }
});

test('capacity omits unrelated tables and distinguishes unreadable counts from zero', async ({ page }) => {
  const { host } = await ledger();
  try {
    host.metadata.tables.push({ name: '不应展示的其他业务', columns: [] });
    host.client.query = async sql => {
      if (sql.includes(backups)) throw new Error('synthetic outage');
      return [{ count: 0 }];
    };
    await page.goto(host.origin + '/console/materials/capacity');
    await expect(page.getByText('物资与场地数据表', { exact: true })).toBeVisible();
    await expect(page.locator('tr').filter({ hasText: backups })).toContainText('无法读取');
    await expect(page.locator('tr').filter({ hasText: flows }).filter({ hasNotText: backups })).toContainText('已统计');
    await expect(page.getByText('不应展示的其他业务')).toHaveCount(0);
    expect(host.writes).toHaveLength(0);
  } finally { await host.close(); }
});
