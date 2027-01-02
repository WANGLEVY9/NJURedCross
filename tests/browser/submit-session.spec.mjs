import { test, expect } from '@playwright/test';

const draftKey = 'nju-rc-submit-draft-v2';
const draft = { kind: 'article', title: '待续的合成稿件', content: '未完成的正文', center: '博爱中心',
  activity: '校园急救体验', articleCategory: '活动预热', savedAt: 123 };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ key, data }) => {
    if (globalThis.sessionStorage.getItem('seeded-draft')) return;
    globalThis.sessionStorage.setItem('seeded-draft', '1');
    globalThis.localStorage.setItem(key, JSON.stringify(data));
  }, { key: draftKey, data: draft });
  await page.route('**/api/public/writing-types', route => route.fulfill({ json: { articleCategories: ['活动预热'] } }));
});

test('a signed-out visit leaves the draft alone and never reads member data', async ({ page }) => {
  await page.clock.install();
  const privateReads = [];
  await page.route('**/api/auth/session', route => route.fulfill({ json: { ok: true, authenticated: false } }));
  await page.route(/\/api\/(?:public\/media\/activities|portal\/pen-name|public\/attachments\/mine)/, route => {
    privateReads.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 401, json: { ok: false } });
  });
  await page.goto('/submit');
  await expect(page.getByRole('link', { name: '登录活动平台', exact: true })).toBeVisible();
  await page.clock.fastForward(1500);
  expect(privateReads).toEqual([]);
  await expect(page.getByText('活动列表未加载', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(key => JSON.parse(globalThis.localStorage.getItem(key)), draftKey)).toEqual(draft);
});

test('typing before the activity list arrives preserves the saved choice', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-reviewer' } });
  await page.route('**/api/public/attachments/mine', route => route.fulfill({ json: { ok: true, attachments: [], config: {} } }));
  const { promise, resolve } = Promise.withResolvers();
  await page.route('**/api/public/media/activities*', async route => {
    await promise;
    return route.fulfill({ json: { ok: true, allActivities: [{ name: draft.activity, center: draft.center }] } });
  });
  try {
    await page.goto('/submit');
    await page.getByRole('button', { name: /下一步.*填写内容/ }).click();
    const title = page.locator('input[name="title"]');
    await expect(title).toHaveValue(draft.title);
    await title.fill('已经编辑的合成稿件');
    const saved = () => page.evaluate(key => JSON.parse(globalThis.localStorage.getItem(key)), draftKey);
    await expect.poll(async () => (await saved()).title).toBe('已经编辑的合成稿件');
    expect((await saved()).activity).toBe(draft.activity);
  } finally {
    resolve();
  }
  await expect(page.locator('select[name="activity"]')).toHaveValue(draft.activity);
  await page.locator('select[name="center"]').selectOption('生命中心');
  await expect(page.locator('select[name="activity"]')).toHaveValue('');
  await expect.poll(() => page.evaluate(key => JSON.parse(globalThis.localStorage.getItem(key)).center, draftKey)).toBe('生命中心');
  expect(await page.evaluate(key => JSON.parse(globalThis.localStorage.getItem(key)).activity, draftKey)).toBe('');
});

test('reloading before autosave keeps the last edit and a valid user-selected column', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-reviewer' } });
  const { promise, resolve } = Promise.withResolvers();
  await page.route('**/api/public/writing-types', async route => {
    await promise;
    return route.fulfill({ json: { articleCategories: ['活动预热', '活动总结', '合成栏目'] } });
  });
  await page.route('**/api/public/media/activities*', route => route.fulfill({
    json: { allActivities: [{ name: draft.activity, center: draft.center }] },
  }));
  const next = page.getByRole('button', { name: /下一步.*填写内容/ });
  const title = page.locator('input[name="title"]');
  const category = page.locator('select[name="articleCategory"]');
  try {
    await page.goto('/submit');
    await next.click();
    await page.locator('.chip-row').getByRole('button', { name: '活动总结', exact: true }).click();
  } finally {
    resolve();
  }
  await expect(page.locator('.chip-row').getByText('合成栏目', { exact: true })).toBeVisible();
  await expect(category).toHaveValue('活动总结');
  await title.fill('最后一次输入的标题');
  await page.reload();
  await next.click();
  await expect(title).toHaveValue('最后一次输入的标题');
  await expect(category).toHaveValue('活动总结');
  await expect(page.locator('select[name="activity"]')).toHaveValue(draft.activity);
  await page.route('**/api/public/writing-types', route => route.fulfill({ json: { articleCategories: ['合成栏目'] } }));
  await page.reload();
  await next.click();
  await expect(page.locator('.chip-row').getByText('合成栏目', { exact: true })).toBeVisible();
  await expect(category).toHaveValue('');
});
