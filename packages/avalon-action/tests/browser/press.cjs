// Inspect the keys in a normal and a reduced-motion context, including a
// held press. Release at the original point, then follow the resulting page.
const { start, setup, hash, pause, save, assert, fs, path, base, file } = require('./common.cjs');
const page = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const relief = fs.readFileSync(path.join(base, 'src/relief.css'), 'utf8').replaceAll('\r\n', '\n');
const art = fs.readFileSync(path.join(base, 'art/window-watercolor.png'));
const original = require('node:crypto').createHash('sha256').update(art).digest('hex');
assert.equal(original, '52cc876d66dfedfc1c63f7e48843ffdeb0482504712cd40bac889c70c84d23a3');
assert.equal(page.split('data:image/png;base64,' + art.toString('base64')).length, 2);
assert.equal(page.split(relief).length, 2);
assert.equal(page.includes('hall-sprig'), false);
const report = { hash, original, artMatches: true, cases: [] };
const read = (btn) =>
  btn.evaluate((e) => {
    const r = e.getBoundingClientRect(),
      s = getComputedStyle(e);
    return {
      top: r.top,
      left: r.left,
      width: r.width,
      height: r.height,
      fill: s.backgroundColor,
      color: s.color,
      bevel: s.backgroundImage.includes('linear-gradient'),
      down: s.getPropertyValue('--down'),
      shadow: s.boxShadow,
      active: e.matches(':active,[data-key-down]'),
    };
  });
async function run(b, size, touch, edge, motion) {
  const t = await setup(b, { size, touch, motion });
  const { ctx, p, act, loc, r, snap } = t;
  const cdp = touch ? await ctx.newCDPSession(p) : null;
  const rec = { size, motion, touch, edge, keys: [] };
  report.cases.push(rec);
  async function press(action, name) {
    const el = await loc(action);
    await el.scrollIntoViewIfNeeded();
    await p.waitForTimeout(185);
    const before = await read(el);
    const x = before.left + before.width / 2;
    const y = before.top + (edge ? 1.5 : before.height / 2);
    if (touch)
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x, y, radiusX: 1, radiusY: 1 }],
      });
    else {
      await p.mouse.move(x, y);
      await p.waitForTimeout(155);
      await p.mouse.down();
    }
    await p.waitForTimeout(155);
    const on = await read(el);
    const target = await p.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-do]')?.dataset.do,
      [x, y]
    );
    const d = on.top - before.top;
    rec.keys.push({
      action,
      name,
      x,
      y,
      travel: d,
      fill: before.fill,
      ink: before.color,
      bevel: before.bevel,
      held: on.active,
      hit: target,
    });
    assert.equal(target, action, 'the original contact must stay on its button');
    assert.ok(
      on.active && before.bevel && d > 0 && d <= 9 && before.shadow !== on.shadow,
      JSON.stringify(rec.keys.at(-1))
    );
    // Transformed DOMRects may differ by a fraction of one layout unit.
    assert.ok(
      Math.abs(on.width - before.width) < 0.01 && Math.abs(on.height - before.height) < 0.01,
      'key resized during press'
    );
    if (name === 'major' || name === 'teamSubmit') assert.equal(before.fill, 'rgb(160, 54, 40)');
    if (!edge || size === '568x320') await snap('press-' + size + '-' + name);
    if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    else await p.mouse.up();
    r.actions++;
    await pause(p);
  }
  try {
    await p.waitForTimeout(220);
    if (touch) {
      // Sliding off or cancelling must not submit, leave a shadow or keep a
      // reference to a hidden choice.
      const el = await loc('start:shared'),
        r0 = await el.boundingBox();
      const pt = { x: r0.x + r0.width / 2, y: r0.y + r0.height / 2 };
      const send = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
      await send('touchStart', pt);
      await pause(p);
      assert.ok((await read(el)).active);
      await send('touchMove', { x: r0.x - 9, y: pt.y });
      await pause(p);
      assert.equal(await el.getAttribute('data-key-down'), null);
      await send('touchCancel');
      await p.waitForTimeout(160);
      await send('touchStart', pt);
      await pause(p);
      assert.ok((await read(el)).active);
      await send('touchCancel');
      await p.waitForTimeout(160);
      assert.equal(await el.getAttribute('data-key-down'), null);
      assert.equal(await p.locator('.hall-menu').count(), 1);
      rec.cancelled = true;
    }
    assert.equal(await p.locator('.hall-key .key-ink svg').count(), 3);
    assert.equal(
      await p
        .locator('.hall-kicker .stroke')
        .first()
        .evaluate((el) => getComputedStyle(el).display),
      'none'
    );
    await press('start:shared', 'major');
    assert.equal(await p.locator('.prep-box').count(), 1);
    await act('home');
    await press('start:solo', 'minor');
    await act('size:10');
    r.group = '10';
    r.mode = 'solo';
    await press('begin', 'setup');
    await t.ready();
    await act('reveal');
    await act('cover');
    const key = await loc('propose');
    assert.ok(await key.isDisabled());
    assert.equal((await read(key)).bevel, false);
    for (const i of [0, 2, 5]) await act('seat:' + i);
    assert.ok(await key.isEnabled());
    await press('propose', 'teamSubmit');
    assert.equal(await t.phase(), 'vote');
    await t.finish();
    rec.passed = true;
    console.log(
      size,
      touch ? 'touch' : 'mouse',
      edge ? 'edge' : 'centre',
      rec.keys.map((r) => r.travel)
    );
  } finally {
    await ctx.close();
    save('press', report);
  }
}
(async () => {
  const b = await start();
  report.browser = b.version();
  try {
    await run(b, '1440x900', false, false, true);
    await run(b, '568x320', true, true, false);
    await run(b, '390x844', true, false, true);
    await run(b, '1024x768', false, true, false);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
