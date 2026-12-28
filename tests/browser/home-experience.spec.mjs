import { test, expect } from '@playwright/test';
test.use({ reducedMotion: 'reduce' });

test('carousel changes image and opens the corresponding supplied article', async ({ page }) => {
  await page.route('**/assets/volunteers/optimized/**', route => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="342"><rect width="900" height="342" fill="#eed"/></svg>' }));
  await page.goto('/');
  const banner = page.locator('.home-banner');
  const centre = banner.locator('.home-banner__frame[data-offset="0"] a');
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/c5LPrlYEmRNtbpblDvED7w');
  await banner.getByRole('button', { name: '下一张图片' }).click();
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/skdvg_VPFqt2D0GaoCoFzQ');
  await banner.getByRole('button', { name: '下一张图片' }).click();
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/WZ5kcdhNIJnHe1kSSeFB6A');
  await expect(centre).toHaveAttribute('rel', 'noopener noreferrer');
  await banner.getByRole('button', { name: '暂停轮播' }).click();
  await expect(banner.getByRole('button', { name: '播放轮播' })).toBeVisible();
});

test('home carousel shows one clear cover with framed caption controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/assets/volunteers/optimized/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="342"><rect width="900" height="342" fill="#d8b4a0"/></svg>',
  }));
  await page.goto('/');
  const banner = page.locator('.home-banner');
  const stage = banner.locator('.home-banner__stage');
  const counter = banner.locator('.home-banner__counter');
  await expect(banner.getByRole('heading', { name: /让善意，\s*在南大发生/ })).toBeVisible();
  await expect(stage.locator('.home-banner__frame')).toHaveCount(3);
  await expect(stage.locator('.home-banner__frame[data-offset="0"]')).toHaveCount(1);
  await expect(banner.locator('.home-banner__dots')).toHaveCount(0);
  await expect(counter).toHaveText('01 / 03');
  await expect(banner.locator('.home-banner__caption')).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/c5LPrlYEmRNtbpblDvED7w');

  const edge = await stage.evaluate(node => {
    const image = node.querySelector('.home-banner__frame[data-offset="0"] img');
    const stageBox = node.getBoundingClientRect();
    const imageBox = image?.getBoundingClientRect();
    return {
      fills: imageBox ? Math.round(stageBox.top) === Math.round(imageBox.top) && Math.round(stageBox.bottom) === Math.round(imageBox.bottom) : false,
      mask: getComputedStyle(node).maskImage,
    };
  });
  expect(edge.fills).toBe(true);
  expect(edge.mask).toBe('none');
  const inactive = stage.locator('.home-banner__frame[data-offset="1"]').first();
  await expect(inactive).toHaveAttribute('aria-hidden', 'true');
  expect(await inactive.evaluate(node => node.inert)).toBe(true);
  const transition = await stage.locator('.home-banner__frame[data-offset="0"]').evaluate(node => {
    const style = getComputedStyle(node);
    return { property: style.transitionProperty, duration: style.transitionDuration };
  });
  expect(transition.property).toContain('opacity');
  expect(transition.property).not.toContain('transform');
  expect(Number.parseFloat(transition.duration)).toBeGreaterThan(0);

  const centre = stage.locator('.home-banner__frame[data-offset="0"] a');
  const next = banner.getByRole('button', { name: '下一张图片' });
  await next.click();
  await expect(counter).toHaveText('02 / 03');
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/skdvg_VPFqt2D0GaoCoFzQ');
  await expect(centre.locator('img')).toHaveAttribute('sizes', /65vw/);
  await expect(banner.locator('.home-banner__caption')).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/skdvg_VPFqt2D0GaoCoFzQ');
  await next.click();
  await expect(counter).toHaveText('03 / 03');
  await next.click();
  await expect(counter).toHaveText('01 / 03');
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/c5LPrlYEmRNtbpblDvED7w');
  await banner.getByRole('button', { name: '上一张图片' }).click();
  await expect(counter).toHaveText('03 / 03');
  await next.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(counter).toHaveText('02 / 03');
  await expect(banner.getByRole('status').filter({ hasText: '第 2 张' })).toBeAttached();
});

test('home hero and lower content share edges at every responsive width', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium');
  await page.goto('/');
  // The banner/impact/cranes are built by client JS; under shard load the first
  // paint can lag goto, so wait for them before measuring geometry.
  await page.locator('.home-banner__controls').waitFor({ state: 'attached' });
  await page.locator('.home-impact').waitFor({ state: 'attached' });
  await page.locator('.home-cranes').waitFor({ state: 'attached' });
  for (const width of [2000, 1440, 1280, 901, 900, 768, 641, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    const geometry = await page.evaluate(() => {
      const box = selector => {
        const rect = document.querySelector(selector).getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
      };
      return {
        hero: box('.home-banner'), impact: box('.home-impact'), cranes: box('.home-cranes'),
        copy: box('.home-banner__copy-main'), stage: box('.home-banner__stage'), bar: box('.home-banner__caption-bar'),
        footer: box('.home-banner__copy-footer'), controls: box('.home-banner__controls'),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    for (const section of [geometry.impact, geometry.cranes]) {
      expect(Math.abs(geometry.hero.left - section.left), `left @ ${width}`).toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.hero.right - section.right), `right @ ${width}`).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(geometry.stage.width / geometry.stage.height - 900 / 342), `cover ratio @ ${width}`).toBeLessThan(0.02);
    expect(geometry.bar.top, `caption below cover @ ${width}`).toBeGreaterThanOrEqual(geometry.stage.bottom - 1);
    expect(geometry.controls.right, `controls inside bar @ ${width}`).toBeLessThanOrEqual(geometry.bar.right + 1);
    if (width <= 900) {
      expect(geometry.copy.bottom, `copy before cover @ ${width}`).toBeLessThanOrEqual(geometry.stage.top + 1);
      expect(geometry.footer.top, `copy footer after controls @ ${width}`).toBeGreaterThanOrEqual(geometry.bar.bottom - 1);
    }
    expect(geometry.overflow, `viewport overflow @ ${width}`).toBe(false);
  }
});

test('homepage content keeps the shared shell and exposes crane messages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.home-redesign')).toBeVisible();
  await expect(page.getByRole('heading', { name: '让善意，乘风而行' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '志愿者风采' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '红会足迹' })).toBeVisible();
  await expect(page.locator('.home-impact__item')).toHaveCount(4);
  await expect(page.locator('.home-impact')).toHaveAttribute('aria-busy', 'false');
  const crane = page.getByRole('button', { name: '展开合成纸鹤的寄语', exact: true });
  await expect(crane).toBeVisible();
  await crane.click();
  await expect(crane.locator('..').locator('.home-crane__note')).toBeVisible();
  await expect(crane.locator('..').locator('.home-crane__note')).toContainText('合成测试寄语');
  await page.keyboard.press('Escape');
  await expect(crane).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('crane submission requires login and stays hidden until it is approved', async ({ page }) => {
  await page.request.post('/api/auth/logout');
  await page.goto('/');
  await page.getByRole('button', { name: '写下寄语', exact: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-member', password: 'synthetic' } });
  await page.goto('/');
  await page.getByRole('button', { name: '写下寄语', exact: true }).click();
  await page.getByLabel('你的寄语').fill('合成测试：愿善意继续飞。');
  await page.getByLabel('署名（选填）').fill('合成小纸鹤');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: '折成纸鹤，送出善意' }).click();
  await expect(page.getByRole('heading', { name: '寄语已提交' })).toBeVisible();
  await expect(page.getByText('您的寄言已提交，正在审核中，审核通过后将在主页进行展示。')).toBeVisible();
  const messages = await (await page.request.get('/api/public/cranes')).json();
  expect(messages.items.some(item => item.author === '合成小纸鹤')).toBe(false);
  await page.getByRole('button', { name: '完成', exact: true }).click();
  await expect(page.locator('.home-crane__note').first()).not.toContainText('合成测试：愿善意继续飞。');
  const wall = await (await page.request.get('/api/community/messages')).json();
  expect(wall.items.some(item => item.author === '合成小纸鹤')).toBe(false);
  await page.request.post('/api/auth/logout');
});
