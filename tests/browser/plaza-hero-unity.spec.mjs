import { test, expect } from '@playwright/test';

// 四个广场共享轮播；活动广场在照片下方显示说明和控件。
const PLAZAS = ['/events', '/outreach', '/community', '/materials'];
const HERO_OBJECT_POSITION = '50% 50%';

test('every plaza shares the same hero carousel shell', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-super' } });
  await page.route('**/api/public/warmth/capabilities', route => route.fulfill({ json: { birthday: { enabled: true, ready: true } } }));
  const firstImages = new Set();
  for (const path of PLAZAS) {
    await page.goto(path);
    const hero = page.locator('.plaza-hero');
    await expect(hero).toBeVisible();
    await expect(hero.locator('h1')).toBeVisible();
    await expect(hero.getByRole('button', { name: '下一张', exact: true })).toBeVisible();
    await expect(hero.getByRole('button', { name: '暂停轮播', exact: true })).toBeVisible();
    if (path === '/outreach') {
      await expect(page.locator('[data-art-scene="editorial"] .page-art__plane')).toBeHidden();
    }
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-fit', 'cover');
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-position', HERO_OBJECT_POSITION);
    if (path === '/events') {
      const gap = await hero.evaluate(node => {
        const image = node.querySelector('.events-hero__art').getBoundingClientRect();
        const controls = node.querySelector('.events-hero__controls').getBoundingClientRect();
        return controls.top - image.bottom;
      });
      expect(gap).toBeGreaterThanOrEqual(-1);
      await expect(hero.locator('.events-hero__light-field-layer')).toHaveCount(0);
    } else if (page.viewportSize().width > 900) {
      const geometry = await hero.evaluate(node => {
        const rect = selector => node.querySelector(selector).getBoundingClientRect();
        return {
          copyRight: rect('.events-hero__copy').right,
          artLeft: rect('.events-hero__art').left,
          artRight: rect('.events-hero__art').right,
          prevLeft: rect('.events-hero__arrow--prev').left,
          prevRight: rect('.events-hero__arrow--prev').right,
          nextLeft: rect('.events-hero__arrow--next').left,
          nextRight: rect('.events-hero__arrow--next').right,
        };
      });
      // 文案与照片各占一条栅格轨道，箭头被钉在照片自己的轨道里：文案轨道在
      // 上一张箭头之前就结束，照片右缘是下一张箭头的边界。满幅出血后照片贴到
      // 视口右缘，箭头不可能再留在照片外侧，因此这里核对的是「不压文案」而不是
      // 「夹在照片两侧」。
      expect(geometry.copyRight, path).toBeLessThanOrEqual(geometry.prevLeft);
      expect(geometry.prevRight, path).toBeLessThanOrEqual(geometry.artRight);
      expect(geometry.nextLeft, path).toBeGreaterThanOrEqual(geometry.artLeft);
      expect(geometry.nextRight, path).toBeLessThanOrEqual(geometry.artRight);
    }
    // 旧版页头不应与新主视觉并存。
    await expect(page.locator('.plaza-intro')).toHaveCount(0);
    const edge = await hero.locator('.events-hero__art').evaluate(node => {
      const style = getComputedStyle(node, '::after');
      return { background: style.backgroundImage, shadow: style.boxShadow };
    });
    // 只有照片的前缘向暖纸淡出；上下缘保持硬边，页头装饰层也不再画在照片上，
    // 否则影像顶部会被插画与光晕盖住。
    if (path !== '/events' && page.viewportSize().width > 640) {
      expect(edge.background, path).toContain('linear-gradient');
      expect(edge.background, path).toMatch(/linear-gradient\(90deg/);
      expect(edge.background, path).toContain('11%');
    } else {
      // 窄屏照片独占一行，前缘淡出只会在左侧留下一条白边。
      expect(edge.background, path).toBe('none');
    }
    expect(edge.shadow, path).toBe('none');
    // 照片必须盖在光晕层之上，并且不再挂载页头插画层。
    if (path !== '/events') {
      const stacking = await hero.evaluate(node => {
        const zIndex = selector => Number.parseInt(getComputedStyle(node.querySelector(selector)).zIndex, 10);
        const pageArt = node.querySelector('.page-art');
        return {
          art: zIndex('.events-hero__art'),
          field: zIndex('.events-hero__light-field-layer'),
          pageArt: pageArt ? getComputedStyle(pageArt).display : 'absent',
        };
      });
      expect(stacking.art, path).toBeGreaterThan(stacking.field);
      expect(stacking.pageArt, path).not.toBe('block');
    }
    const dots = hero.locator('.events-hero__dots button');
    // 各广场影像数量可以不同（活动广场 6 张、其余 3 张），只要求可轮播。
    await expect.poll(() => dots.count()).toBeGreaterThan(1);
    await expect(dots.nth(0)).toHaveAttribute('aria-current', 'true');
    await hero.getByRole('button', { name: '下一张', exact: true }).click();
    await expect(dots.nth(1)).toHaveAttribute('aria-current', 'true');
    await expect(hero.locator('.events-hero__art img[data-hero-entering]')).toHaveCount(1);
    await expect(hero.getByRole('status').filter({ hasText: '第 2 张' })).toBeAttached();
    // 交叉淡入期间新旧两帧短暂共存，取最后一帧（新图），并在过渡结束后核对只保留一帧。
    const alt = await hero.locator('.events-hero__art img').last().getAttribute('alt');
    expect(alt, path).toBeTruthy();
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-fit', 'cover');
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-position', HERO_OBJECT_POSITION);
    await expect.poll(() => hero.locator('.events-hero__art img').count()).toBe(1);
    if (path === '/materials') {
      await hero.getByRole('button', { name: '下一张', exact: true }).click();
      await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-fit', 'cover');
      await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-position', HERO_OBJECT_POSITION);
      await expect(hero.locator('.events-hero__art img').last()).toHaveAttribute('alt', /校红会文创周边/);
    }
    firstImages.add(alt);
  }
  // 每个广场首图不同，后续替换各自影像时也不会退回同一套。
  expect(firstImages.size).toBe(PLAZAS.length);
});

test('short plazas let the footer follow their content', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Desktop plaza geometry');
  for (const path of ['/materials', '/outreach']) {
    for (const [width, height] of [[1920, 1080], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      await expect(page.locator('.plaza-hero')).toBeVisible();
      const geometry = await page.evaluate(() => {
        const frame = document.querySelector('.plaza-frame');
        const tail = frame.lastElementChild.getBoundingClientRect();
        const footer = document.querySelector('.pfoot').getBoundingClientRect();
        return { gap: footer.top - tail.bottom, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
      });
      // 页脚紧跟最后一个板块：预留整屏高度会在卡片和页脚之间留出几百像素空白带。
      expect(geometry.gap, `${path} @ ${width}`).toBeGreaterThanOrEqual(24);
      expect(geometry.gap, `${path} @ ${width}`).toBeLessThanOrEqual(64);
      expect(geometry.overflow, `${path} @ ${width}`).toBe(false);
    }
  }
});

test('photo wall hangs the console photographs and its lightbox always closes', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-super' } });
  // 总览页不再插主视觉，照片集中在独立模块。
  await page.goto('/console/overview');
  await expect(page.locator('.overview-hero')).toHaveCount(0);
  await page.goto('/console/gallery');
  const photos = page.locator('.gallery-photo');
  await expect(photos.first()).toBeVisible({ timeout: 20000 });
  expect(await photos.count()).toBeGreaterThanOrEqual(3);
  const first = photos.first();
  const image = first.locator('img');
  expect(await image.getAttribute('src')).toContain('/assets/volunteers/optimized/');
  // 相纸里的照片必须落在相纸内，且保持 3:2 —— 上一版就是照片撑破卡片铺满整页。
  const cardBox = await first.boundingBox();
  const imageBox = await image.boundingBox();
  expect(imageBox.width).toBeLessThanOrEqual(cardBox.width + 1);
  expect(imageBox.height).toBeLessThanOrEqual(cardBox.height + 1);
  expect(Math.abs(imageBox.width / imageBox.height - 1.5)).toBeLessThan(0.05);

  // 窗口很矮时放大预览：图片必须留在视口内，顶部关闭按钮不能被图片顶出屏幕。
  await page.setViewportSize({ width: 1080, height: 520 });
  const lightbox = page.locator('.lightbox');
  await first.click();
  await expect(lightbox).toBeVisible();
  const head = await page.locator('.lightbox__head').boundingBox();
  const preview = await page.locator('.lightbox__img').boundingBox();
  expect(head.y).toBeGreaterThanOrEqual(0);
  expect(preview.y).toBeGreaterThanOrEqual(head.y + head.height - 1);
  expect(preview.y + preview.height).toBeLessThanOrEqual(520);
  await page.locator('.lightbox__head').getByRole('button', { name: '关闭' }).click();
  await expect(lightbox).toHaveCount(0);
  // Esc 与点击图片外的空白同样能关。
  await first.click();
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toHaveCount(0);
  await first.click();
  await expect(lightbox).toBeVisible();
  await page.locator('.lightbox__figure').click({ position: { x: 6, y: 6 } });
  await expect(lightbox).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 720 });
  // 活动工作区顶部同样不再有横幅。
  await page.goto('/console/events');
  await expect(page.locator('.workspace-hero')).toHaveCount(0);
});
