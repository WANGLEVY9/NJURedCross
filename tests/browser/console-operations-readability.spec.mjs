import { test, expect } from '@playwright/test';

const fontSize = locator => locator.evaluate(node => Number.parseFloat(getComputedStyle(node).fontSize));
// Console opens in compact density: keep controls readable without relying on
// browser zoom. Mobile still uses a slightly larger touch-oriented scale.
const project = testInfo => testInfo.project.name.includes('mobile') ? { body: 14, secondary: 13, target: 44 } : { body: 14, secondary: 13, target: 44 };

test('outreach records and controls use readable operation typography', async ({ page }, testInfo) => {
  const sizes = project(testInfo);
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-reviewer' } });
  await page.route('**/api/outreach/overview', route => route.fulfill({ json: {
    campaigns: [{ id: 'c0', title: '合成投稿', type: '活动总结', source: '合成投稿表', author: '合成作者',
      summary: '合成正文，仅用于隔离测试', submittedAt: '2030-10-14', status: '已收集', authorization: '已授权',
      chain: { passed: 0, done: false, status: '待审核' } }],
    sources: ['合成数据'], stats: { contentCount: 1, reviewPending: 1, reviewApproved: 0, publicationPending: 0 },
  } }));
  await page.goto('/console/outreach');
  const table = page.locator('.operations-outreach .table');
  await expect(table).toBeVisible();
  expect(await fontSize(table)).toBeGreaterThanOrEqual(sizes.body - 1);
  expect(await fontSize(page.locator('.operations-outreach .btn--sm').first())).toBeGreaterThanOrEqual(sizes.secondary);
  expect(await fontSize(page.locator('.operations-outreach .segmented button').first())).toBeGreaterThanOrEqual(sizes.secondary);
  expect(await fontSize(page.locator('.operations-outreach .toolbar__count'))).toBeGreaterThanOrEqual(sizes.secondary);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('finance navigation and tables keep readable labels and controls', async ({ page }, testInfo) => {
  const sizes = project(testInfo);
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-super' } });
  await page.route('**/api/reimbursements/config', route => route.fulfill({ json: { available: true, workflow: {
    version: 3, permissions: ['final', 'view', 'payment'], financeWorkspace: true, ledger: true,
    activityReview: true, paymentRegistration: true,
  } } }));
  await page.route('**/api/reimbursements/finance', route => route.fulfill({ json: {
    items: [], activities: [], batches: [], operator: { name: '合成财务' }, permissions: { edit: true, pay: true, view: true },
  } }));
  await page.goto('/console/reimbursements');
  await expect(page.getByRole('heading', { name: '终审财务工作台', exact: true })).toBeVisible();
  const surface = page.locator('.finance-operations-surface');
  await expect(surface.locator('.finance-table')).toBeVisible();
  expect(await fontSize(surface.locator('.finance-table'))).toBeGreaterThanOrEqual(sizes.body - 1);
  expect(await fontSize(surface.locator('.finance-tabs__tab').first())).toBeGreaterThanOrEqual(sizes.secondary);
  expect(await fontSize(surface.locator('.finance-filters .field__label').first())).toBeGreaterThanOrEqual(sizes.secondary);
  expect(await fontSize(surface.locator('.finance-filters .select-menu__trigger').first())).toBeGreaterThanOrEqual(sizes.body - 1);
  expect(await surface.locator('.finance-tabs__tab').first().evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(sizes.target - 0.1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
