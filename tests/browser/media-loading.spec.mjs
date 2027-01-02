import { test, expect } from '@playwright/test';
import { MEDIA } from '../../public/app/portal/media-manifest.js';

const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="342"><rect width="900" height="342" fill="#eeddd0"/></svg>';

test('isolated preview provides every responsive media variant but rejects unknown files', async ({ page }) => {
  const sources = new Set(Object.values(MEDIA).flatMap(media => [media.src, ...media.srcset.split(',').map(candidate => candidate.trim().split(/\s+/)[0])]));
  let fixture;
  for (const source of sources) {
    const response = await page.request.get(source);
    expect(response.status(), source).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
    const bytes = await response.body();
    expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    fixture ??= bytes;
    expect(bytes.equals(fixture)).toBe(true);
  }
  expect((await page.request.get('/assets/volunteers/optimized/not-configured.webp')).status()).toBe(404);
});

test('activity carousel retains its decoded photograph during a slow or failed switch', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('**/assets/volunteers/optimized/**', async route => {
    if (route.request().url().includes('/activity-2-')) await gate;
    if (route.request().url().includes('/activity-3-')) return route.abort();
    return route.fulfill({ contentType: 'image/svg+xml', body: picture });
  });
  await page.route('**/assets/events-carousel/activity-03.webp', route => route.abort());
  try {
    // 主视觉现在走托管媒体的响应式变体：切换中的第二张会被拦截，
    // 因此只等导航提交，影像就绪由下面的轮询判定。
    await page.goto('/events', { waitUntil: 'commit' });
    const art = page.locator('.events-hero__art');
    const counter = page.locator('.events-hero__counter');
    const caption = page.locator('.events-hero__caption-text');
    await expect.poll(() => art.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    const first = await art.locator('img').getAttribute('src');
    await page.getByRole('button', { name: '下一张', exact: true }).click();
    await expect(art).toHaveAttribute('aria-busy', 'true');
    await expect(art.locator('img')).toHaveAttribute('src', first);
    await expect(counter).toHaveText('01 / 06');
    await expect(caption).toHaveText('南京大学红十字会青春风采展志愿者合影');
    release();
    await expect(art.locator('img')).toHaveAttribute('alt', '红十字会成员手持会旗与项目奖牌合影');
    await expect(counter).toHaveText('02 / 06');
    await expect(caption).toHaveText('红十字会成员手持会旗与项目奖牌合影');
    await page.getByRole('button', { name: '下一张', exact: true }).click();
    await expect(art).not.toHaveAttribute('aria-busy', 'true');
    await expect(art.locator('img')).toHaveAttribute('alt', '红十字会成员手持会旗与项目奖牌合影');
    await expect(counter).toHaveText('02 / 06');
    await expect(caption).toHaveText('红十字会成员手持会旗与项目奖牌合影');
    await expect(page.getByRole('status').filter({ hasText: '这张影像暂未加载' })).toBeAttached();
  } finally { release(); }
});

test('homepage uses same-origin responsive media and prioritizes its first photograph', async ({ page }) => {
  const external = [];
  page.on('request', request => { if (request.url().includes('mmbiz.qpic.cn')) external.push(request.url()); });
  await page.route('**/api/public/home-images/**', route => route.fulfill({ contentType: 'image/svg+xml', body: picture }));
  await page.goto('/');
  const hero = page.locator('.home-banner__frame[data-offset="0"] img');
  await expect.poll(() => hero.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  await expect(hero).toHaveAttribute('loading', 'eager');
  await expect(hero).toHaveAttribute('fetchpriority', 'high');
  await expect(hero).toHaveAttribute('srcset', /\/api\/public\/home-images\/cover-1-480-\w+ 480w/);
  await expect(page.locator('.home-volunteers__photos img').nth(2)).toHaveAttribute('srcset', /volunteer-3-1600-\w+ 1600w/);
  expect(await hero.evaluate(image => new URL(image.currentSrc).origin === location.origin)).toBe(true);
  await expect(page.locator('.home-volunteers__photos img').first()).toHaveAttribute('loading', 'lazy');
  expect(external).toEqual([]);
});

test('homepage keeps a slide and its article link usable when its photograph fails', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/public/home-images/**', route => route.request().url().includes('/cover-2-') ? route.abort() : route.fulfill({ contentType: 'image/svg+xml', body: picture }));
  await page.route('https://mmbiz.qpic.cn/**', route => route.abort());
  await page.goto('/');
  const centre = page.locator('.home-banner__frame[data-offset="0"]');
  await expect.poll(() => centre.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  // 第二张的两级来源都被掐断：轮播照常转过去，坏掉的那格退化成占位而不是把舞台清空。
  await page.getByRole('button', { name: '下一张图片' }).click();
  await expect(centre.locator('.home-photo__empty')).toBeVisible();
  await expect(centre.locator('a')).toHaveAttribute('href', 'https://mp.weixin.qq.com/s/skdvg_VPFqt2D0GaoCoFzQ');
});

test('homepage fallback removes only the original cover header without exposing the frame', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const original = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="382"><rect width="900" height="382" fill="#eeddd0"/></svg>';
  await page.route('**/api/public/home-images/**', route => route.fulfill({ status: 404, body: '' }));
  await page.route('https://mmbiz.qpic.cn/**', route => route.fulfill({ contentType: 'image/svg+xml', body: original }));
  await page.goto('/');
  const stage = page.locator('.home-banner__stage');
  await expect.poll(() => stage.locator('.home-banner__frame[data-offset="0"] img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
  const fills = await stage.evaluate(node => {
    const stageBox = node.getBoundingClientRect();
    const frame = node.querySelector('.home-banner__frame[data-offset="0"]');
    const imageBox = frame.querySelector('img').getBoundingClientRect();
    return {
      cropped: frame.querySelector('.home-photo').classList.contains('home-photo--crop'),
      top: Math.round(imageBox.top - stageBox.top),
      bottom: Math.round(stageBox.bottom - imageBox.bottom),
    };
  });
  expect(fills.cropped).toBe(true);
  expect(fills.top).toBeLessThan(0);
  expect(Math.abs(fills.bottom)).toBeLessThanOrEqual(1);
});
