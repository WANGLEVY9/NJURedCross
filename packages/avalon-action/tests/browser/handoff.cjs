// A physical key can repeat after the card closes, while another seat owns the device.
const { assert, setup, start, url, save } = require('./common.cjs');

async function handoff(browser, size) {
  const t = await setup(browser, { size, fallback: true });
  const { p, panel, act, loc, r } = t;
  try {
    await t.choose('5', 'shared');
    await t.begin();
    await (await loc('receive')).focus();
    await p.keyboard.press('Enter');
    assert.equal(await panel(), 'identity');
    await (await loc('nextCard')).focus();
    await p.keyboard.down('Enter');
    assert.equal(await panel(), '');
    const focus = await p.evaluate(() => document.activeElement?.dataset.do || '');
    for (let i = 0; i < 3; i++) await p.keyboard.down('Enter');
    await p.keyboard.up('Enter');
    const repeat = await panel();
    const exposed = await p.locator('.your-card').count();
    if (!repeat) {
      await act('receive');
      assert.equal(await panel(), 'identity');
      await act('nextCard');
      assert.match(await p.locator('.move-title').innerText(), /3 号/);
    }
    return { size, focus, repeat, exposed, errors: r.errors };
  } finally {
    await t.ctx.close();
  }
}

async function noCanvas(browser) {
  const p = await browser.newPage({ offline: true, locale: 'zh-CN' });
  const errors = [];
  p.on('pageerror', error => errors.push(error.message));
  await p.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  try {
    await p.goto(url);
    const visible = await p.locator('[data-do="start:shared"]').isVisible();
    if (visible) {
      await p.locator('[data-do="start:shared"]').click();
      await p.locator('[data-do="begin"]').click();
      await p.locator('[data-do="receive"]').click();
      await p.locator('[data-do="nextCard"]').click();
      assert.match(await p.locator('.move-title').innerText(), /2 号/);
    }
    return { visible, errors };
  } finally {
    await p.close();
  }
}

async function main() {
  const browser = await start();
  try {
    const report = { noCanvas: await noCanvas(browser), cases: [] };
    for (const size of ['1440x900', '390x844', '568x320']) report.cases.push(await handoff(browser, size));
    console.log(JSON.stringify(report));
    save('handoff', report);
    for (const row of report.cases) {
      assert.equal(row.repeat, '');
      assert.equal(row.exposed, 0);
      assert.deepEqual(row.errors, []);
    }
    assert.equal(report.noCanvas.visible, true);
    assert.deepEqual(report.noCanvas.errors, []);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
