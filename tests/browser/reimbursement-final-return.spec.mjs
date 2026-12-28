import { test, expect } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { reimbursementTableServer } from '../helpers/reimbursements-table-server.js';

test('a final reviewer can send one request back to initial review before any activity summary exists', async ({ page }) => {
  const f = await reimbursementTableServer(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    const service = f.fixture.makeService({ workflowVersion: 3 });
    const pdf = await PDFDocument.create(); pdf.addPage([300, 200]);
    const { bundle } = await service.preprocess({ id: 'synthetic-owner' }, [{ name: 'synthetic.pdf', bytes: Buffer.from(await pdf.save()), kind: 'invoice', expenseItemId: 'a' }]);
    await service.summaries.saveActivity({ id: 'synthetic-final', financePermissions: ['final'] }, { id: 'synthetic-return-event', name: '合成退回活动',
      campus: '苏州', date: '2026-10-20', location: '合成地点', participantCount: 1, description: '终审逐笔退回验证' });
    const submitted = (await service.submit({ id: 'synthetic-owner' }, { name: '合成退回申请人', amount: '15.00', purpose: '终审逐笔退回验证',
      bankAccount: '0000000000000000', activityId: 'synthetic-return-event', expenseItems: [{ id: 'a', label: '合成退回物资', amount: '15.00' }],
      bundleId: bundle.id, idempotencyKey: bundle.id })).request;
    const sent = (await service.review({ id: 'synthetic-li', financePermissions: ['initial'] }, submitted.id,
      { action: 'initial-approve', revision: submitted.revision, stateVersion: submitted.stateVersion, materialsChecked: true })).request;
    expect(sent.status).toBe('final_pending');

    f.state.username = 'admin';
    await page.goto(f.origin + '/console/reimbursements');
    await expect(page.getByRole('heading', { name: '终审财务工作台', exact: true })).toBeVisible();
    await page.locator('[name="financeSearch"]').fill('合成退回物资');
    const row = page.locator('tr[data-finance-item]').filter({ hasText: '合成退回物资' });
    await expect(row.getByRole('button', { name: '退回初审', exact: true })).toBeVisible();
    await row.getByRole('button', { name: '退回初审', exact: true }).click();
    const note = page.locator('[name="financeFinalReturnNote"]');
    await expect(note).toBeVisible();
    await page.getByRole('button', { name: '确认退回初审', exact: true }).click();
    await expect(page.getByText('请填写退回原因', { exact: true })).toBeVisible();
    await note.fill('发票抬头不符合要求，请补充后重新提交');
    await page.getByRole('button', { name: '确认退回初审', exact: true }).click();
    await expect(note).toHaveCount(0);

    const items = (await (await page.request.get(f.origin + '/api/reimbursements/finance')).json()).items;
    expect(items.find(item => item.label === '合成退回物资').status).toBe('initial_returned');
    expect(errors).toEqual([]);
  } finally { await f.close(); }
});
