// Start the local Next production server, then run node tests/campus-guide-next-e2e.mjs.
// Override SAMPLE_PORT or PORTAL_CHROME to use a different port or local browser binary.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const port = Number(process.env.SAMPLE_PORT ?? 3100);
assert.ok(Number.isInteger(port) && port > 0 && port <= 65535);
const baseURL = 'http://127.0.0.1:' + port;
const browser = await chromium.launch({ executablePath: process.env.PORTAL_CHROME || undefined });
const term = 'C++ & 急救#1';
const sessions = [
  ['a', term, '鼓楼', '报名中'],
  ['b', term, '仙林', '报名中'],
  ['c', '急救进阶', '鼓楼', '报名中'],
  ['d', '往期培训', '苏州', '已结束'],
].map(([eventId, name, campus, status]) => ({
  eventId, name, campus, status, location: campus + '校区', activityCategory: '博爱中心',
  capacity: 10, remaining: 3, startAt: '2030-04-12T08:00:00+08:00', endAt: '2030-04-12T10:00:00+08:00',
}));
const stats = { openPrograms: 3, openSeats: 9, totalRegistrations: 1442, inventoryCategories: 6 };

async function exercise(width) {
  const phone = width < 600;
  const page = await browser.newPage({
    baseURL, locale: 'zh-CN', reducedMotion: 'reduce', hasTouch: phone, isMobile: phone,
    viewport: { width, height: phone ? 844 : 930 },
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  const portraits = [];
  let reads = 0;
  let offline = false;
  let brokenImage = false;
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (url.origin !== baseURL) return route.abort();
    if (/^\/api\/.*(?:telemetry|metrics)/.test(path)) return route.fulfill({ json: { ok: true } });
    if (route.request().method() !== 'GET') {
      errors.push('unexpected write ' + path);
      return route.abort();
    }
    if (path.startsWith('/api/')) {
      if (path === '/api/auth/session') return route.fulfill({ json: { ok: true, authenticated: false } });
      if (path === '/api/public/overview' && url.searchParams.get('view') === 'stats') {
        return route.fulfill({ json: { ok: true, stats, partial: false } });
      }
      if (path === '/api/public/events') {
        reads++;
        return offline
          ? route.fulfill({ status: 503, json: { error: '暂不可用' } })
          : route.fulfill({ json: { ok: true, events: sessions } });
      }
      if (path === '/api/public/cranes') return route.fulfill({ json: { ok: true, items: [] } });
      if (path === '/api/public/showcase') return route.fulfill({ json: { ok: true, groups: [] } });
      errors.push('unexpected read ' + path);
      return route.fulfill({ status: 404, json: {} });
    }
    if (path.startsWith('/assets/')) {
      // The standalone frontend does not include the sibling site's image server.
      return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>' });
    }
    const match = path.match(/\/_next\/static\/media\/gege-(\d\d)\./);
    if (match) {
      portraits.push(match[1]);
      if (brokenImage) return route.fulfill({ status: 404, body: '' });
      const response = await route.fetch();
      const original = new URL('../packages/uno-campus/public/assets/campus/gege-' + match[1] + '.webp', import.meta.url);
      if (!(await response.body()).equals(await readFile(original))) errors.push('render changed ' + match[1]);
      return route.fulfill({ response });
    }
    return route.continue();
  });

  const guide = page.locator('.campus-guide');
  const trigger = page.locator('.station-filter > button');
  const picker = page.locator('#station-campuses');
  const search = page.getByRole('searchbox', { name: '搜索活动、地点' });
  const rows = page.locator('.event-row');
  const openHome = async () => {
    await page.goto('/');
    await page.locator('.home-impact[aria-busy="false"]').waitFor();
    await page.waitForFunction(() => globalThis.document.querySelector('.campus-guide img')?.complete);
  };
  try {
    await openHome();
    assert.equal(reads, 0, 'the homepage must not load the catalogue');
    assert.deepEqual(portraits, ['14'], 'only load the visible render');
    await guide.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: '红格格的校园指南' });
    for (const [i, href] of ['/events', '/status', '/materials/borrow', '/community#games'].entries()) {
      await dialog.locator('button[aria-pressed]').nth(i).click();
      assert.equal(await dialog.locator('a').getAttribute('href'), href);
      await dialog.locator('img').evaluate(img => img.decode());
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => globalThis.document.activeElement?.matches('.campus-guide'));
    assert.equal(reads, 0);
    await trigger.click();
    await picker.getByText('鼓楼', { exact: true }).waitFor();
    assert.equal(await picker.locator('[aria-pressed]').count(), 3, 'only unique open campuses + all');
    await page.keyboard.press('Escape');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await trigger.click();
    await picker.getByText('鼓楼', { exact: true }).click();
    assert.equal(reads, 1, 'reuse the short-lived public result');
    await search.fill('  ' + term + '  ');
    if (phone) {
      // Older engines support URLSearchParams but lack its size getter.
      // Restore it before the next route renders.
      await search.evaluate(input => {
        const proto = URLSearchParams.prototype;
        const size = Object.getOwnPropertyDescriptor(proto, 'size');
        try {
          Reflect.deleteProperty(proto, 'size');
          input.form.requestSubmit();
        } finally {
          if (size) Object.defineProperty(proto, 'size', size);
        }
      });
    } else await search.press('Enter');
    await rows.first().waitFor();
    const result = new URL(page.url());
    assert.equal(result.pathname, '/events');
    assert.equal(result.searchParams.get('campus'), '鼓楼');
    assert.equal(result.searchParams.get('q'), term);
    assert.equal(result.hash, '#activity-finder');
    await page.waitForFunction(() => {
      const bar = globalThis.document.getElementById('activity-finder')?.getBoundingClientRect();
      const header = globalThis.document.querySelector('header')?.getBoundingClientRect();
      return bar && header && bar.top >= header.bottom && bar.bottom <= globalThis.innerHeight;
    });
    assert.equal(await rows.count(), 1);
    assert.ok((await rows.first().innerText()).includes(term));

    await openHome();
    await page.getByRole('link', { name: '查看全部活动', exact: true }).click();
    await rows.filter({ hasText: '往期培训' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('status'), 'all');
    // The activity plaza also keeps one blood programme entrance without open shifts.
    assert.equal(await rows.filter({ hasText: '献血车志愿服务' }).count(), 1);
    assert.equal(await rows.count(), sessions.length + 1);

    offline = true;
    brokenImage = true;
    await openHome();
    await guide.locator('img[hidden]').waitFor({ state: 'attached' });
    await guide.locator('svg').first().waitFor();
    await trigger.click();
    const retry = picker.getByRole('button', { name: '获取校区失败，重试' });
    await retry.waitFor();
    offline = false;
    await retry.click();
    await picker.getByText('仙林', { exact: true }).waitFor();
    await search.click();
    await picker.waitFor({ state: 'hidden' });
    await search.press('Enter');
    await rows.first().waitFor();
    assert.equal(await rows.count(), sessions.length, 'a blank search shows three open events and the blood programme');
    assert.equal(await rows.filter({ hasText: '往期培训' }).count(), 0);
    assert.deepEqual(errors, []);
    console.log('Campus guide and activity search passed at ' + width + 'px');
  } finally {
    await page.close();
  }
}

try {
  for (const width of [390, 1440]) await exercise(width);
} finally {
  await browser.close();
}
