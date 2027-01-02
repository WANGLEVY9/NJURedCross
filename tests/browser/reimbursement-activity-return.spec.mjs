import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { summaryBatchDenied } from '../helpers/finance-retry.mjs';
import { reimbursementTableServer } from '../helpers/reimbursements-table-server.js';

test('the activity review page returns one request or the whole batch to initial review', async ({ page }) => {
  const f = await reimbursementTableServer(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const service = f.fixture.makeService({ workflowVersion: 3 });
    await service.summaries.saveActivity({ id: 'synthetic-final', financePermissions: ['final'] }, { id: 'synthetic-batch-event',
      name: '合成批量退回活动', campus: '苏州', date: '2026-10-20', location: '合成地点', participantCount: 2, description: '活动终审退回验证' });
    const submitFinal = async (label, amount) => {
      const pdf = await PDFDocument.create(); pdf.addPage([300, 200]);
      const { bundle } = await service.preprocess({ id: 'synthetic-owner' }, [{ name: `${label}.pdf`, bytes: Buffer.from(await pdf.save()), kind: 'invoice', expenseItemId: 'a' }]);
      const submitted = (await service.submit({ id: 'synthetic-owner' }, { name: `申请人${label}`, amount, purpose: `退回验证${label}`,
        bankAccount: '0000000000000000', activityId: 'synthetic-batch-event', expenseItems: [{ id: 'a', label, amount }],
        bundleId: bundle.id, idempotencyKey: bundle.id })).request;
      return (await service.review({ id: 'synthetic-li', financePermissions: ['initial'] }, submitted.id,
        { action: 'initial-approve', revision: submitted.revision, stateVersion: submitted.stateVersion, materialsChecked: true })).request;
    };
    const first = await submitFinal('甲物资', '10.00'), second = await submitFinal('乙物资', '20.00');
    expect([first.status, second.status]).toEqual(['final_pending', 'final_pending']);

    f.state.username = 'admin';
    await page.goto(`${f.origin}/console/reimbursements/summary?activity=synthetic-batch-event`);
    await expect(page.getByRole('heading', { name: '活动终审', exact: true })).toBeVisible();
    const rows = page.locator('tr[data-summary-item]');
    await expect(rows).toHaveCount(2);
    await summaryBatchDenied(page, f.origin);
    await page.reload();
    await expect(rows).toHaveCount(2);
    const profile = page.locator('.finance-activity-info');
    await profile.locator('summary').click();
    await expect(profile.getByText('活动终审退回验证', { exact: true })).toBeVisible();
    expect((await profile.locator('dd').first().boundingBox()).width).toBeGreaterThan(120);
    expect(await page.locator('.material-summary').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);

    const row = rows.filter({ hasText: '甲物资' });
    const secondRow = rows.filter({ hasText: '乙物资' });
    await secondRow.getByRole('checkbox').uncheck();
    await expect(page.getByRole('button', { name: '退回本批 1 笔申请', exact: true })).toBeVisible();
    await page.locator('[name=summaryHandlerPhone]').fill('SYNTHETIC');
    const amount = row.getByRole('spinbutton');
    await amount.fill('7.50');
    await page.getByRole('button', { name: '生成报销单和合并材料', exact: true }).click();
    await expect(page.getByText('甲物资：核定金额有调整，请填写原因。', { exact: true })).toBeVisible();
    await expect(row.getByRole('textbox')).toBeFocused();
    await row.getByRole('button', { name: '退回初审', exact: true }).click();
    await page.getByRole('button', { name: /^确认退回/ }).click();
    await expect(page.getByText('请填写退回原因', { exact: true })).toBeVisible();
    await page.locator('[name="activityReturnNote"]').fill('发票抬头不符合要求');
    await page.getByRole('button', { name: /^确认退回/ }).click();
    await expect(rows).toHaveCount(1);
    await expect(page.locator('[name="activityReturnNote"]')).toHaveCount(0);

    await expect(page.getByRole('button', { name: '退回所选申请', exact: true })).toBeDisabled();
    await secondRow.getByRole('checkbox').check();
    await page.getByRole('button', { name: '退回本批 1 笔申请', exact: true }).click();
    await page.locator('[name="activityReturnNote"]').fill('整批材料需重做');
    await page.getByRole('button', { name: /^确认退回/ }).click();
    await expect(rows).toHaveCount(0);
    await expect(page.locator('[name="activityReturnNote"]')).toHaveCount(0);

    const items = (await (await page.request.get(f.origin + '/api/reimbursements/finance')).json()).items;
    expect(items.filter(item => ['甲物资', '乙物资'].includes(item.label)).map(item => item.status)).toEqual(['initial_returned', 'initial_returned']);
    expect(errors).toEqual([]);
    f.state.username = 'initial-suzhou';
    await page.reload();
    await expect(page.getByText('当前账号没有活动终审查看权限', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '物资借用', exact: true })).toHaveCount(0);
  } finally { await f.close(); }
});
