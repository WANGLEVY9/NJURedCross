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

test('home carousel shows three slides at once and fades the strip into the paper', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.route('**/mmbiz.qpic.cn/**', route => route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="342"><rect width="900" height="342" fill="#d8b4a0"/></svg>',
  }));
  await page.goto('/');
  const banner = page.locator('.home-banner');
  const stage = banner.locator('.home-banner__stage');
  // 三张真实封面加上两端各两张克隆，克隆让轮播可以一直朝一个方向转下去。
  await expect(stage.locator('.home-banner__frame')).toHaveCount(7);
  await expect(stage.locator('.home-banner__frame[data-offset="0"]')).toHaveCount(1);
  await expect(stage.locator('.home-banner__frame[data-offset="1"]')).toHaveCount(1);
  await expect(stage.locator('.home-banner__frame[data-offset="-1"]')).toHaveCount(1);

  // 舞台不再叠一层向页面底色淡出的遮罩：那层遮罩会把照片的上下缘洗成纸色，
  // 正是「图片顶部被遮蔽」的来源。中间那张必须自己撑满舞台的上下缘。
  const edge = await stage.evaluate(node => {
    const style = getComputedStyle(node, '::after');
    const image = node.querySelector('.home-banner__frame[data-offset="0"] img');
    const stageBox = node.getBoundingClientRect();
    const imageBox = image ? image.getBoundingClientRect() : null;
    return {
      background: style.backgroundImage,
      shadow: style.boxShadow,
      fills: imageBox ? Math.round(stageBox.top) === Math.round(imageBox.top) && Math.round(stageBox.bottom) === Math.round(imageBox.bottom) : false,
      mask: getComputedStyle(node).maskImage,
    };
  });
  expect(edge.background).toBe('none');
  expect(edge.shadow).toBe('none');
  expect(edge.fills).toBe(true);
  expect(edge.mask).toContain('linear-gradient');

  // 两侧只是陪衬：不可聚焦、不可点击，也不该被读屏念出来。
  const peek = stage.locator('.home-banner__frame[data-offset="1"]');
  await expect(peek).toHaveAttribute('aria-hidden', 'true');
  expect(await peek.evaluate(node => node.inert)).toBe(true);

  const transition = await stage.locator('.home-banner__frame[data-offset="0"]').evaluate(node => {
    const style = getComputedStyle(node);
    return { property: style.transitionProperty, duration: style.transitionDuration };
  });
  expect(transition.property).toContain('transform');
  expect(transition.property).toContain('opacity');
  expect(Number.parseFloat(transition.duration)).toBeGreaterThan(0);

  // 转满一圈回到第一张，中途经过克隆区再静默换回真身。
  const centre = stage.locator('.home-banner__frame[data-offset="0"] a');
  await banner.getByRole('button', { name: '下一张图片' }).click();
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/skdvg_VPFqt2D0GaoCoFzQ');
  await banner.getByRole('button', { name: '下一张图片' }).click();
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/WZ5kcdhNIJnHe1kSSeFB6A');
  await banner.getByRole('button', { name: '下一张图片' }).click();
  await expect(centre).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/c5LPrlYEmRNtbpblDvED7w');
  await expect(stage.locator('.home-banner__frame')).toHaveCount(7);
});

test('homepage content keeps the shared shell and exposes crane messages', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.home-redesign')).toBeVisible();
  await expect(page.getByRole('heading', { name: '让善意，乘风而行' })).toBeVisible();
  await expect(page.locator('.home-volunteers')).toBeHidden();
  // 志愿者节隐藏后没人给这一行定高：.home-footprints 的 contain:size 会让列表塌成 0 高。
  // li 自身仍有盒子、只是被裁掉，toBeVisible() 查不出来，必须量列表的可视高度。
  await expect.poll(() => page.locator('.home-footprints__list').evaluate(list => list.clientHeight)).toBeGreaterThan(0);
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
