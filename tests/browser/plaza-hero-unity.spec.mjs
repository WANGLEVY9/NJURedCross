import { test, expect } from '@playwright/test';

// 四个广场共用同一套主视觉组件：结构、轮播控件与可达性一致，只有文案与影像不同。
const PLAZAS = ['/events', '/outreach', '/community', '/materials'];
const HERO_OBJECT_POSITION = '50% 50%';
const CONTENT_SELECTORS = {
  '/events': ['.events-categories', '.discovery-filters'],
  '/outreach': ['.outreach-channels'],
  '/community': ['.community-programs'],
  '/materials': ['.square-grid'],
};
const slideTotal = path => path === '/events' ? '06' : '03';

test('every plaza shares the same hero carousel shell', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { username: 'synthetic-super' } });
  await page.route('**/api/public/warmth/capabilities', route => route.fulfill({ json: { birthday: { enabled: true, ready: true } } }));
  const firstImages = new Set();
  for (const path of PLAZAS) {
    await page.goto(path);
    const hero = page.locator('.plaza-hero');
    const total = slideTotal(path);
    const objectFit = page.viewportSize().width <= 640 ? 'contain' : 'cover';
    await expect(hero).toHaveClass(/events-hero--framed/);
    await expect(hero).toBeVisible();
    await expect(hero).toBeVisible();
    await expect(hero.locator('h1')).toBeVisible();
    await expect(hero.getByRole('button', { name: '下一张', exact: true })).toBeVisible();
    await expect(hero.getByRole('button', { name: '暂停轮播', exact: true })).toBeVisible();
    if (path === '/outreach') {
      await expect(page.locator('[data-art-scene="editorial"] .page-art__plane')).toBeHidden();
    }
    if (path === '/events') {
      await expect(page.locator('[data-art-scene="directory"] .page-art__plane')).toBeHidden();
    }
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-fit', objectFit);
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-position', path === '/events' ? '50% 48%' : HERO_OBJECT_POSITION);
    if (page.viewportSize().width > 900) {
      const geometry = await hero.evaluate(node => {
        const rect = selector => node.querySelector(selector).getBoundingClientRect();
        return {
          artLeft: rect('.events-hero__art').left,
          artRight: rect('.events-hero__art').right,
          artBottom: rect('.events-hero__art').bottom,
          barTop: node.querySelector('.events-hero__caption-bar')?.getBoundingClientRect().top,
          prevLeft: rect('.events-hero__arrow--prev').left,
          nextRight: rect('.events-hero__arrow--next').right,
        };
      });
      expect(geometry.barTop, path).toBeGreaterThanOrEqual(geometry.artBottom - 1);
      expect(geometry.prevLeft, path).toBeGreaterThanOrEqual(geometry.artLeft);
      expect(geometry.nextRight, path).toBeLessThanOrEqual(geometry.artRight);
    }
    // 旧版页头不应与新主视觉并存。
    await expect(page.locator('.plaza-intro')).toHaveCount(0);
    const edge = await hero.locator('.events-hero__art').evaluate(node => {
      const style = getComputedStyle(node, '::after');
      return { background: style.backgroundImage, shadow: style.boxShadow };
    });
    // 四个广场都使用清晰照片边界，不再在照片左侧叠加暖纸渐变。
    expect(edge.background, path).toBe('none');
    expect(edge.shadow, path).toBe('none');
    // 照片必须盖在光晕层之上，并且不再挂载页头插画层。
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
    const dots = hero.locator('.events-hero__dots button');
    const counter = hero.locator('.events-hero__counter');
    await expect(dots).toHaveCount(0);
    await expect(counter).toHaveText(`01 / ${total}`);
    const firstAlt = await hero.locator('.events-hero__art img').last().getAttribute('alt');
    await expect(hero.locator('.events-hero__caption-text')).toHaveText(firstAlt);
    await hero.getByRole('button', { name: '下一张', exact: true }).click();
    await expect(counter).toHaveText(`02 / ${total}`);
    await expect(hero.locator('.events-hero__art img[data-hero-entering]')).toHaveCount(1);
    await expect(hero.getByRole('status').filter({ hasText: '第 2 张' })).toBeAttached();
    // 交叉淡入期间新旧两帧短暂共存，取最后一帧（新图），并在过渡结束后核对只保留一帧。
    const alt = await hero.locator('.events-hero__art img').last().getAttribute('alt');
    expect(alt, path).toBeTruthy();
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-fit', objectFit);
    await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-position', path === '/events' ? '50% 45%' : HERO_OBJECT_POSITION);
    await expect.poll(() => hero.locator('.events-hero__art img').count()).toBe(1);
    if (path === '/materials') {
      await hero.getByRole('button', { name: '下一张', exact: true }).click();
      await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-fit', objectFit);
      await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-position', HERO_OBJECT_POSITION);
      await expect(counter).toHaveText('03 / 03');
      await expect(hero.locator('.events-hero__art img').last()).toHaveAttribute('alt', /校红会文创周边/);
    }
    firstImages.add(alt);
  }
  // 每个广场首图不同，后续替换各自影像时也不会退回同一套。
  expect(firstImages.size).toBe(PLAZAS.length);
});

test('every framed hero aligns with its content and keeps controls inside the frame', async ({ page }) => {
  for (const path of PLAZAS) {
    for (const width of [2000, 1440, 1280, 900, 768, 641, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto(path);
      const hero = page.locator('.events-hero--framed');
      await expect(hero).toBeVisible();
      if (path === '/events') {
        await expect(hero.getByRole('link', { name: '浏览可报名活动' })).toHaveAttribute('href', '#activity-results');
      }
      const geometry = await page.evaluate(selectors => {
        const box = selector => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
        };
        return {
          hero: box('.events-hero--framed'),
          content: selectors.map(selector => ({ selector, ...box(selector) })),
          art: box('.events-hero--framed .events-hero__art'),
          title: box('.events-hero--framed h1'),
          copyFooter: box('.events-hero--framed .events-hero__copy-footer'),
          bar: box('.events-hero__caption-bar'),
          controls: box('.events-hero--framed .events-hero__controls'),
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        };
      }, CONTENT_SELECTORS[path]);
      for (const content of geometry.content) {
        for (const edge of ['left', 'right']) {
          expect(Math.abs(geometry.hero[edge] - content[edge]), `${path} ${content.selector} ${edge} @ ${width}`).toBeLessThanOrEqual(1);
        }
      }
      expect(geometry.title.bottom, `${path} title clear of copy footer @ ${width}`).toBeLessThanOrEqual(geometry.copyFooter.top + 1);
      if (width > 900) {
        const expectedHeight = Math.min(520, Math.max(360, width * 0.34));
        expect(Math.abs(geometry.art.height - expectedHeight), `${path} desktop photo height @ ${width}`).toBeLessThanOrEqual(1);
      }
      if (width <= 640) {
        expect(Math.abs(geometry.art.width / geometry.art.height - 1.5), `${path} mobile photo ratio @ ${width}`).toBeLessThan(0.02);
        await expect(hero.locator('.events-hero__art img').last()).toHaveCSS('object-fit', 'contain');
      }
      expect(geometry.bar.top, `${path} caption below photo @ ${width}`).toBeGreaterThanOrEqual(geometry.art.bottom - 1);
      expect(geometry.controls.left, `${path} controls left @ ${width}`).toBeGreaterThanOrEqual(geometry.bar.left);
      expect(geometry.controls.right, `${path} controls right @ ${width}`).toBeLessThanOrEqual(geometry.bar.right + 1);
      expect(geometry.overflow, `${path} viewport overflow @ ${width}`).toBe(false);
    }
  }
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
