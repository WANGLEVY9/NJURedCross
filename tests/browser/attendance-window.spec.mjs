import { test, expect } from '@playwright/test';

const registration = {
  code: 'WR-ORD', eventName: '已结束的普通活动', eventId: 'evt-ord', status: '已确认',
  result: '报名成功', date: '2026-11-06', slot: '14:00-16:00', location: '仙林',
  eventStatus: '已结束', attendanceOpen: true, attendanceSubmitted: false,
};

async function open(page, requests = []) {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-reviewer' } });
  await page.route('**/api/portal/workflow/me', route => route.fulfill({
    json: { ok: true, registrations: [registration], ledger: [], attendanceRequests: requests },
  }));
  await page.goto('/workflow-events?view=records&records=active');
  const card = page.locator('.blood-registration');
  await expect(card.locator('summary').filter({ hasText: '现场签到' })).toBeVisible();
  await card.locator('summary').filter({ hasText: '现场签到' }).click();
  return card;
}

test('an ended ordinary shift still offers late check-in and a written explanation', async ({ page }) => {
  const posts = [];
  await page.route('**/api/portal/workflow/registrations/*/attendance-request', route => {
    posts.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true, request: { status: 'pending' } } });
  });
  const card = await open(page);
  await expect(card.getByRole('button', { name: '提交补签说明' })).toBeVisible();
  await card.locator('[name="attendanceRequestReason"]').fill('值班医生延后确认，未能在现场上传照片');
  await card.getByRole('button', { name: '提交补签说明' }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0].reason).toContain('值班医生延后确认');
});

test('a pending explanation is shown as awaiting verification and cannot be duplicated', async ({ page }) => {
  const card = await open(page, [{
    id: 'req-1', registration_code: 'WR-ORD', event_id: 'evt-ord', account_id: 'own',
    student_id: '999990001', reason: '纸质签到凭证', status: 'pending', created_at: '2026-11-07T10:00:00Z',
  }]);
  await expect(card).toContainText('补签说明待核实');
  await expect(card.getByRole('button', { name: '提交补签说明' })).toBeDisabled();
});

test('other scheduled shifts cannot hide personal records or the late check-in action', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-reviewer' } });
  const wishlist = await page.request.get('/api/portal/workflow/wishlist');
  expect(wishlist.ok()).toBe(true);
  expect((await wishlist.json()).wishlist).toEqual(expect.any(Array));
  const previous = { ...registration, code: 'WR-OLD', eventId: 'older', eventName: '已完成的历史活动',
    status: '已签到', attendanceOpen: false, attendanceSubmitted: true };
  await page.route('**/api/portal/workflow/me', route => route.fulfill({
    json: { ok: true, registrations: [registration, previous], ledger: [] },
  }));
  await page.route('**/api/public/workflow/events', route => route.fulfill({
    json: { ok: true, events: [{ id: 'another', name: '无关的排班活动', scheduled: true,
      registrationOpen: true, date: '2030-01-12', slot: '09:00-11:00', location: '鼓楼', capacity: 2 }] },
  }));
  await page.goto('/workflow-events?view=records');
  const records = page.locator('#workflow-records');
  await expect(records.getByRole('button', { name: '正在进行' })).toBeVisible();
  await page.getByRole('button', { name: '刷新班次' }).click();
  await expect(records.getByRole('heading', { name: registration.eventName })).toBeVisible();
  await expect(records.locator('summary').filter({ hasText: '现场签到' })).toBeVisible();
  await records.getByRole('button', { name: '历史报名' }).click();
  await expect(records.getByRole('heading', { name: previous.eventName })).toBeVisible();
  await expect(records.getByText(registration.eventName, { exact: true })).toHaveCount(0);
});
