import assert from 'node:assert/strict';

export function calendarFixture() {
  const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const rows = Array.from({ length: 6 }, (_, i) => ({
    _id: 'sample-' + i, 活动ID: 'sample-' + i, 活动名称: '合成日历活动' + i,
    报名日期: day, 状态: '报名中', 组织类别: '生命中心', 报名页配置: '{}',
  }));
  const fixture = {
    status: 200,
    events: rows,
    calls: 0,
    respond: route => {
      fixture.calls++;
      const status = fixture.status;
      const json = status === 200 ? { ok: true, events: fixture.events } : status === 403
        ? { ok: false, code: 'event_scope_forbidden', message: '当前账号缺少活动管理权限。' }
        : { ok: false, message: '临时读取失败。' };
      return route.fulfill({ status, json });
    },
  };
  return fixture;
}

export async function checkCalendarRefresh(page, fixture) {
  const refresh = page.getByRole('button', { name: '刷新日历', exact: true });
  const more = page.getByRole('button', { name: /另有 .* 项活动/ }).first();
  const links = page.locator('.activity-calendar-card');
  const drawer = page.getByRole('dialog').last();
  const focus = () => page.evaluate(() => globalThis.dispatchEvent(new Event('focus')));
  const nextRead = () => page.waitForResponse(response => new URL(response.url()).pathname === '/api/volunteer/workflow/calendar');
  await more.waitFor();
  fixture.status = 503;
  await refresh.click();
  await page.getByText(/更新失败.*保留上次结果/).first().waitFor();
  assert.equal(await links.count(), 3);

  fixture.status = 200;
  await more.click();
  const last = drawer.getByText('合成日历活动5', { exact: true });
  await last.waitFor();
  fixture.events = fixture.events.slice(0, 5);
  await Promise.all([nextRead(), focus()]);
  await last.waitFor({ state: 'detached' });
  await drawer.getByText('合成日历活动4', { exact: true }).waitFor();
  assert.equal(await drawer.locator('.activity-calendar-card').count(), 5);

  fixture.status = 403;
  await Promise.all([nextRead(), focus()]);
  await page.getByText(/已暂停自动更新/).first().waitFor();
  await drawer.waitFor({ state: 'detached' });
  assert.equal(await links.count(), 0);
  const before = fixture.calls;
  await focus();
  await page.evaluate(() => globalThis.document.dispatchEvent(new Event('visibilitychange')));
  fixture.status = 200;
  fixture.events = fixture.events.slice(0, 2).map(row => ({ ...row, 活动名称: '合成同名活动' }));
  await refresh.click();
  await page.getByText('合成同名活动', { exact: true }).first().waitFor();
  assert.equal(fixture.calls, before + 1, 'denied calendar only resumes after a manual refresh');
  await links.first().click();
  await drawer.locator('.activity-calendar-card').nth(1).waitFor();
  fixture.status = 403;
  await Promise.all([nextRead(), focus()]);
  await drawer.waitFor({ state: 'detached' });
  assert.equal(await links.count(), 0);
}
