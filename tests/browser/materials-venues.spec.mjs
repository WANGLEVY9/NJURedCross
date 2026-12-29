import { test as base, expect } from '@playwright/test';
import { materialProductionServer } from '../helpers/material-production-server.js';
import { productionManager, productionOwner } from '../helpers/material-production-fixture.js';
import { createVenueService } from '../../lib/materials/venue-service.js';
import {
  VENUE_ROOM_TABLE, VENUE_ROOM_COLUMNS, VENUE_APPLICATION_TABLE, VENUE_APPLICATION_COLUMNS,
} from '../../lib/materials/venue-schema.js';

// The existing isolated host serves the real pages and session API. Use its
// in-memory Base for venue operations so retries can be checked against actual rows.
const test = base.extend({
  host: async ({ page }, use) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const host = await materialProductionServer();
    try { await use(host); } finally { await host.close(); }
  },
});
test.use({ timezoneId: 'America/Los_Angeles' });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const room = { name: '合成活动室', location: '合成楼', openTime: '08:30', closeTime: '17:30', capacity: 12 };

function venueService(host) {
  for (const [name, columns] of [[VENUE_ROOM_TABLE, VENUE_ROOM_COLUMNS], [VENUE_APPLICATION_TABLE, VENUE_APPLICATION_COLUMNS]]) {
    host.data[name] = [];
    host.metadata.tables.push({ name, columns: Object.entries(columns).map(([name, type]) => ({ name, type })) });
  }
  return createVenueService({ client: host.client, listRows: host.list, actor: productionManager, now: () => '2035-01-02 08:30' });
}

async function retryAfterLostResponse(page, path, save) {
  const attempts = [];
  await page.route(path, async route => {
    const body = route.request().postDataJSON();
    attempts.push(body);
    const result = await save(body);
    if (attempts.length === 1) return route.fulfill({ status: 502, json: { ok: false, message: '写入结果尚未确认' } });
    return route.fulfill({ json: result });
  });
  return attempts;
}

test('preview and missing venue tables keep both surfaces closed without fetching private records', async ({ page, host }) => {
  host.state.role = 'manager';
  const calls = [];
  await page.route(/\/api\/(public\/)?venues\b/, route => {
    calls.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 503, json: { ok: false, code: 'venue_not_ready' } });
  });
  let preview = true;
  await page.route('**/api/auth/session', async route => {
    const response = await route.fetch(), json = await response.json();
    json.user.localPreview = preview;
    await route.fulfill({ response, json });
  });
  for (const mode of [true, false]) {
    preview = mode;
    for (const path of ['/materials/rooms', '/console/materials/rooms']) {
      await page.goto(host.origin + path);
      await expect(page.getByText('活动室预约功能建设中', { exact: true })).toBeVisible();
    }
    expect(calls).toEqual(preview ? [] : ['/api/public/venues', '/api/venues']);
  }
});

test('anonymous visitors see rooms without requesting any application records', async ({ page, host }) => {
  host.state.signedIn = false;
  const service = venueService(host);
  await service.createRoom(room);
  await page.route('**/api/public/venues', async route => route.fulfill({ json: await service.rooms(true) }));
  await page.goto(host.origin + '/materials/rooms');
  await expect(page.getByRole('heading', { name: room.name })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: '登录活动平台' })).toBeVisible();
  await expect(button(page, '申请借用')).toHaveCount(0);
  expect(host.requests.some(request => request.path.startsWith('/api/public/venues/'))).toBe(false);
});

test('a Beijing-time application survives a lost response and disappears when the account changes', async ({ page, host }) => {
  const service = venueService(host);
  const { room: { id } } = await service.createRoom(room);
  await page.clock.setFixedTime(new Date('2035-01-02T08:30:00+08:00'));
  await page.route('**/api/public/venues', async route => route.fulfill({ json: await service.rooms(true) }));
  await page.route('**/api/public/venues/my-applications', async route => route.fulfill({ json: await service.listApplications({}, productionOwner.id) }));
  const path = '**/api/public/venues/' + id + '/applications';
  const attempts = await retryAfterLostResponse(page, path,
    body => service.submitApplication({ ...body, roomId: id }, productionOwner));
  let beforeRefresh;
  await page.route(path, route => {
    beforeRefresh = route.request().postDataJSON();
    return route.fulfill({ status: 403, json: { ok: false, code: 'csrf_failed' } });
  }, { times: 1 });

  await page.goto(host.origin + '/materials/rooms');
  await button(page, '申请借用').click();
  await expect(page.locator('[name=start]')).toHaveAttribute('min', '2035-01-02T08:30');
  await page.locator('[name=start]').fill('2035-01-02T08:30');
  await page.locator('[name=end]').fill('2035-01-03T10:00');
  await page.locator('[name=purpose]').fill('合成培训用途');
  const submit = button(page, '提交申请');
  await submit.click();
  await expect(page.locator('[name=end]')).toHaveAttribute('aria-invalid', 'true');
  expect(attempts).toHaveLength(0);
  await page.locator('[name=end]').fill('2035-01-02T10:00');
  await submit.click();
  await expect(page.getByRole('dialog')).toContainText('写入结果尚未确认');
  await page.clock.setFixedTime(new Date('2035-01-02T08:31:00+08:00'));
  await submit.click();
  await expect(page.getByText('合成培训用途', { exact: true })).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(beforeRefresh).toEqual(attempts[0]);
  expect(attempts[0]).toMatchObject({ start: '2035-01-02 08:30', end: '2035-01-02 10:00', requestId: expect.stringMatching(/\S/) });
  expect(attempts[1]).toEqual(attempts[0]);
  expect(host.data[VENUE_APPLICATION_TABLE]).toHaveLength(1);

  host.state.role = 'other';
  await page.evaluate(async () => { await (await import('/app/core/api.js')).refreshSession(); });
  await expect(page.getByRole('main')).not.toContainText('合成培训用途');
  await expect(button(page, '取消申请')).toHaveCount(0);
});

test('a session refresh must not replay a pending application under a different account', async ({ page, host }) => {
  const service = venueService(host);
  await service.createRoom(room);
  await page.route('**/api/public/venues', async route => route.fulfill({ json: await service.rooms(true) }));
  await page.route('**/api/public/venues/my-applications', route => route.fulfill({ json: { ok: true, applications: [] } }));
  let writes = 0;
  await page.route('**/api/public/venues/*/applications', route => {
    writes++;
    host.state.role = 'other';
    return route.fulfill({ status: 403, json: { ok: false, code: 'csrf_failed' } });
  });
  await page.goto(host.origin + '/materials/rooms');
  await button(page, '申请借用').click();
  await page.locator('[name=start]').fill('2099-01-03T10:00');
  await page.locator('[name=end]').fill('2099-01-03T11:00');
  await page.locator('[name=purpose]').fill('仅本人可见');
  const submit = await button(page, '提交申请').elementHandle();
  await submit.click();
  await expect(page.getByRole('main')).toContainText('登录状态已变更');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // The old button detaches when the session changes, before the request settles.
  await expect.poll(() => submit.evaluate(node => node.disabled)).toBe(false);
  expect(writes).toBe(1);
});

test('room creation retries once, status filters and boolean review decisions stay in sync', async ({ page, host }) => {
  host.state.role = 'manager';
  const service = venueService(host), reviews = [];
  const { room: { id } } = await service.createRoom(room);
  const submit = (start, end) => service.submitApplication({ roomId: id, purpose: '合成会议', start: '2035-01-03 ' + start, end: '2035-01-03 ' + end }, productionOwner);
  const first = await submit('09:00', '10:00'), second = await submit('10:00', '11:00');
  let reads = 0;
  await page.route('**/api/venues?view=workspace', async route => {
    reads++;
    await route.fulfill({ json: await service.workspace() });
  });
  await page.route('**/api/venues/applications/*/review', async route => {
    const body = route.request().postDataJSON();
    reviews.push(body);
    await route.fulfill({ json: await service.reviewApplication(route.request().url().split('/').at(-2), body) });
  });
  const attempts = await retryAfterLostResponse(page, '**/api/venues/rooms', body => service.createRoom(body));
  let rejected;
  await page.route('**/api/venues/rooms', route => {
    rejected = route.request().postDataJSON();
    return route.fulfill({ status: 400, json: { ok: false, message: '请更正场地名称' } });
  }, { times: 1 });

  await page.goto(host.origin + '/console/materials/rooms');
  const calendar = page.locator('section.wsregion').filter({ hasText: '占用安排' });
  await expect(calendar).toContainText('2035-01-03 09:00');
  await expect(calendar).not.toContainText(productionOwner.realName);
  await expect(calendar).not.toContainText('合成会议');
  expect(reads).toBe(1);
  expect(host.requests.filter(request => request.path.startsWith('/api/venues/'))).toEqual([]);
  await button(page, '新增场地').click();
  await page.locator('[name=name]').fill('待修改名称');
  await button(page, '创建场地').click();
  await expect(page.getByRole('dialog')).toContainText('请更正场地名称');
  await page.locator('[name=name]').fill('合成会议室');
  await button(page, '创建场地').click();
  await expect(page.getByRole('dialog')).toContainText('写入结果尚未确认');
  await button(page, '创建场地').click();
  await expect(page.getByText('合成会议室', { exact: true })).toBeVisible();
  expect(attempts).toHaveLength(2);
  expect(rejected.requestId).toMatch(/\S/);
  expect(attempts[0].requestId).not.toBe(rejected.requestId);
  expect(attempts[0].requestId).toMatch(/\S/);
  expect(attempts[1]).toEqual(attempts[0]);
  expect(host.data[VENUE_ROOM_TABLE]).toHaveLength(2);

  await button(page, '关闭通知').click();
  const pending = page.getByRole('radio', { name: '待审批', exact: true });
  const beforeFilter = reads;
  await pending.click();
  await expect(pending).toBeChecked();
  expect(reads).toBe(beforeFilter);
  const row = application => page.locator('tr[data-row-key="' + application.id + '"]');
  await row(first.application).click();
  await button(page, '通过').click();
  await button(page, '确认通过').click();
  await expect(row(first.application)).toHaveCount(0);
  await button(page, '关闭通知').click();
  await row(second.application).click();
  await button(page, '不通过').click();
  await page.locator('#overlay-root textarea').fill('合成意见');
  await button(page, '提交').click();
  await expect(row(second.application)).toHaveCount(0);
  expect(reviews).toEqual([{ approve: true }, { approve: false, reason: '合成意见' }]);
});
