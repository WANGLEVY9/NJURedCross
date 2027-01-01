import { expect, test } from '@playwright/test';
import { PLAZA_GAMES } from '../../public/app/portal/plaza-games.js';

test('each illustration is a single real link, gameplay is clear of the dock and return goes to the shelf', async ({ page }) => {
  await page.goto('/community');
  for (const game of PLAZA_GAMES) {
    const card = page.locator('#' + game.id + '-entry');
    await expect(card.locator('a')).toHaveCount(1);
    await card.scrollIntoViewIfNeeded();
    const cover = card.locator('.game-print');
    await expect.poll(() => cover.evaluate(el => {
      const b = el.getBoundingClientRect();
      return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
        ?.closest('a')?.getAttribute('href');
    })).toBe(game.href);
    const box = await cover.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(new RegExp(game.href + '$'));
    const back = page.getByRole('link', { name: '返回内建广场' });
    await expect(back).toHaveAttribute('href', '/community#games');
    await expect(page.locator('.mobile-dock')).toBeHidden();
    if (game.id === 'climate') {
      await expect(page.locator('.cs-landing')).toBeVisible();
      await expect(page.locator('.cs-landing').getByRole('button', { name: '好友联机' })).toBeVisible();
    } else if (game.id !== 'mahjong') {
      const stage = page.locator('.game-frame__stage');
      await expect(stage).toBeVisible();
      await expect.poll(() => stage.evaluate(el => {
        const b = el.getBoundingClientRect();
        return b.height > 180 && b.bottom <= innerHeight + 1 &&
          document.elementFromPoint(b.left + b.width / 2, b.bottom - 6) === el;
      })).toBe(true);
    }
    await back.click();
    await expect(page).toHaveURL(/\/community#games$/);
    await expect(page.locator('#games')).toBeVisible();
    await expect.poll(() => page.locator('#games').evaluate(el => {
      const top = el.getBoundingClientRect().top;
      return top >= document.querySelector('.phead').getBoundingClientRect().bottom - 1 && top < innerHeight / 2;
    })).toBe(true);
  }
});

test('filters select supported play modes and the instructions launch the same native route', async ({ page }) => {
  await page.goto('/community');
  const shelf = page.locator('#games');
  await expect(shelf.locator('.game-ticket')).toHaveCount(5);
  for (const [name, expected] of [
    ['单人练习', ['uno', 'mahjong', 'avalon']],
    ['同屏聚会', ['boai', 'avalon', 'climate']],
    ['好友联机', ['uno', 'boai', 'mahjong', 'avalon', 'climate']],
    ['全部', ['uno', 'boai', 'mahjong', 'avalon', 'climate']],
  ]) {
    const filter = shelf.getByRole('button', { name, exact: true });
    await filter.click();
    await expect(filter).toHaveAttribute('aria-pressed', 'true');
    await expect(shelf.locator('.game-ticket')).toHaveCount(expected.length);
    await expect(shelf.locator('.game-ticket__seats')).toHaveText(
      expected.map(id => name === '单人练习' ? '1 人' : PLAZA_GAMES.find(game => game.id === id).seats),
    );
    expect(await shelf.locator('.game-ticket').evaluateAll(cards => cards.map(card => card.dataset.game))).toEqual(expected);
  }
  for (const game of PLAZA_GAMES) {
    const card = page.locator('#' + game.id + '-entry');
    const trigger = card.getByRole('button', { name: game.title + '玩法说明' });
    await trigger.click();
    const guide = page.getByRole('dialog');
    await expect(guide).toContainText(game.title);
    await expect(guide.locator('li')).toHaveCount(3);
    await expect(guide.getByRole('link')).toHaveAttribute('href', game.href);
    await page.keyboard.press('Escape');
    await expect(guide).toHaveCount(0);
  }
});

test('all entries remain usable when the capability request is pending, then fails and images are missing', async ({ page }) => {
  const requests = [];
  page.on('request', req => { if (/\/games\//.test(new URL(req.url()).pathname)) requests.push(req.url()); });
  let done;
  const gate = new Promise(resolve => { done = resolve; });
  await page.route('**/api/public/warmth/capabilities', async route => {
    await gate;
    await route.fulfill({ status: 503, json: { ok: false } });
  });
  await page.route('**/assets/page-art/game-*.webp*', route => route.abort());
  await page.goto('/community');
  const shelf = page.locator('#games');
  await expect(shelf.locator('.game-ticket')).toHaveCount(5);
  await shelf.getByRole('button', { name: '同屏聚会' }).click();
  await expect(shelf.locator('.game-ticket')).toHaveCount(3);
  done();
  await expect(page.locator('.community-programs--loading')).toHaveCount(0);
  await expect(shelf.getByRole('button', { name: '同屏聚会' })).toHaveAttribute('aria-pressed', 'true');
  await shelf.getByRole('button', { name: '全部', exact: true }).click();
  for (const game of PLAZA_GAMES) {
    await expect(shelf.locator('#' + game.id + '-entry a')).toHaveAttribute('href', game.href);
  }
  expect(requests).toEqual([]);
});
