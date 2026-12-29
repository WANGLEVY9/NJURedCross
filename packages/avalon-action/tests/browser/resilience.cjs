// Private-page lifecycle, host controls, offline entry and WebGL recovery.
const { start, setup, hash, assert, save, pause, selector, sizes } = require('./common.cjs');
const { sheetMetrics } = require('./measure.cjs');
const report = { hash, cases: [] };
async function run(b, id, options, work) {
  const t = await setup(b, options);
  t.r.name = id;
  report.cases.push(t.r);
  try {
    await work(t);
    if (id === 'reload') t.r.passed = true;
    else await t.finish();
    console.log(id, 'ok', t.r.actions);
  } catch (e) {
    console.error(id, e.stack.slice(0, 550));
    t.r.failure = e.message.slice(0, 280);
    process.exitCode = 1;
    if (!(await t.p.locator('dialog[open][data-secret]').count()))
      await t.snap(id + '-error').catch(() => {});
  } finally {
    await t.ctx.close();
    save('resilience', report);
  }
}
async function hidden(t) {
  // A synthetic visibilitychange supplements the trusted blur coverage in shared.cjs.
  await t.p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await t.panel(), '');
  assert.equal(
    await t.p
      .locator('dialog>*,.ticket,.your-card,.intel,.shown-player,.name-mark,dialog[data-secret]')
      .count(),
    0
  );
  t.r.visibilityChecks = (t.r.visibilityChecks || 0) + 1;
}
async function host(t) {
  const { act, r, p, loc, panel } = t;
  await t.choose('9-hidden', 'shared');
  await act('handover:host');
  await act('begin');
  assert.equal(await p.locator('.council').count(), 0);
  const pin = p.locator('[data-field=pin]');
  await pin.fill('8426');
  await hidden(t);
  assert.equal(await pin.inputValue(), '');
  await pin.fill('8426');
  await t.begin();
  assert.equal(await panel(), 'roster');
  assert.equal(await p.locator('.shown-player').count(), 9);
  await hidden(t);
  await act('roster');
  assert.equal(await panel(), 'unlock');
  const input = p.locator('dialog [data-field=unlock]');
  assert.equal(await input.inputValue(), '');
  await input.fill('2468');
  await act('unlock');
  assert.equal(await input.inputValue(), '');
  assert.equal(await p.locator('.shown-player').count(), 0);
  await input.fill('8426');
  await act('unlock');
  assert.equal(await panel(), 'roster');
  await act('cover');
  assert.equal(await p.locator('.shown-player').count(), 0);
  await act('settings');
  const sheet = await p.evaluate(sheetMetrics);
  r.settingsOverflow = sheet.scroll;
  assert.ok(
    sheet.controls.every(([, w, h, a, z]) => w > 0 && a >= 0 && z >= 0),
    'host settings visible ' + JSON.stringify(sheet)
  );
  await act('close');
  await act('skip');
  await act('fastForward');
  for (const s of [0, 1, 2]) await act('seat:' + s);
  await act('propose');
  await act('ballot');
  await act('pickVote:no');
  await hidden(t);
  assert.equal(await p.locator('.c-voted').count(), 0);
  await act('ballot');
  assert.ok(await (await loc('castVote')).isDisabled());
  await act('pickVote:yes');
  await p.keyboard.press('Escape');
  assert.equal(await panel(), '');
  assert.equal(await p.locator('.ticket,.c-voted').count(), 0);
  for (let j = 0; j < 9; j++) await t.vote(true);
  await act('ballot');
  await act('pickVote:yes');
  await hidden(t);
  assert.ok((await p.locator('.tally-now').innerText()).includes('0/3'));
  await act('ballot');
  assert.ok(await (await loc('castVote')).isDisabled());
  await act('cover');
  const persisted = await p.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  assert.ok(!/8426|2468|teamVotes|missionVotes|highRisk|selected|身份|本局/.test(persisted));
  await act('exit');
  await act('leave');
  assert.equal(await p.locator('dialog>*,.c-job,.ticket,.your-card,.shown-player').count(), 0);
  await t.choose('9-hidden', 'shared');
  assert.equal(await pin.inputValue(), '');
}
async function rematch(t) {
  const { act, p, panel, phase, vote } = t;
  await t.choose('5', 'shared');
  await act('handover:host');
  await p.locator('[data-field=pin]').fill('8426');
  await t.begin();
  await act('cover');
  await act('skip');
  await act('fastForward');
  for (const size of [2, 3, 2]) {
    for (let i = 0; i < size; i++) await act('seat:' + i);
    await act('propose');
    for (let i = 0; i < 5; i++) await vote(true);
    for (let i = 0; i < size; i++) await vote(true);
    await act('proceed');
  }
  assert.equal(await phase(), 'assassination');
  await act('suspect');
  await act(await p.locator('dialog .av-person:enabled').first().getAttribute('data-do'));
  await act('makeAccusation');
  assert.equal(await panel(), 'recap');
  await act('again');
  const pin = p.locator('dialog [data-field=unlock]');
  assert.equal(await panel(), 'unlock');
  assert.equal(await phase(), 'over');
  assert.equal(await pin.inputValue(), '');
  await pin.fill('2468');
  await act('unlock');
  assert.equal(await pin.inputValue(), '');
  assert.equal(await phase(), 'over');
  assert.equal(await p.locator('dialog .shown-player').count(), 0);
  await pin.fill('8426');
  await hidden(t);
  assert.equal(await phase(), 'over');
  await act('recap');
  await act('again');
  assert.equal(await pin.inputValue(), '');
  await pin.fill('8426');
  await act('unlock');
  assert.equal(await phase(), 'night');
  assert.equal(await panel(), 'roster');
  assert.equal(await p.locator('dialog .shown-player').count(), 5);
  await hidden(t);
  await act('roster');
  assert.equal(await panel(), 'unlock');
  await pin.fill('8426');
  await act('unlock');
  assert.equal(await panel(), 'roster');
  await act('cover');
  await act('exit');
  await act('leave');
  assert.ok(!/8426|2468/.test(await p.evaluate(() => JSON.stringify([localStorage, sessionStorage]))));
}
async function online(t) {
  const { act, p, r } = t;
  assert.equal((await p.locator('[data-do="start:online"]').innerText()).trim(), '联机预览');
  await act('start:online');
  assert.ok((await p.locator('.preparation').innerText()).includes('仅预览房间设置'));
  await act('size:9');
  await act('version:hidden');
  await p.locator('[data-field=name]').fill('本机预览');
  await act('begin');
  assert.equal(await p.locator('[data-scene=home]').count(), 1);
  assert.ok((await p.locator('.av-toast').innerText()).includes('仅预览联机设置'));
  await act('start:online');
  await act('onlineTab:join');
  await p.locator('[data-field=roomId]').fill('DEMO');
  await act('begin');
  assert.equal(await p.locator('.council,.lobby,.waiting').count(), 0);
  assert.equal(await p.locator('[data-scene=home]').count(), 1);
  await act('roles');
  const cards = p.locator('dialog .entry-role img');
  assert.equal(await cards.count(), 8);
  assert.equal(
    await cards.evaluateAll(
      async (ims) =>
        (
          await Promise.all(
            ims.map(async (im) => {
              await im.decode();
              return im.naturalWidth > 0;
            })
          )
        ).filter(Boolean).length
    ),
    8
  );
  await act('close');
  r.roleCards = 8;
}
async function restore(t) {
  const { act, p, ready, r, snap } = t;
  await t.choose('10');
  await t.begin();
  await act('seat:0');
  await p.waitForTimeout(380);
  const lost = await p.evaluate(() => {
    const ext = window.proofContext.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    window.proofLoss = ext;
    ext.loseContext();
    return true;
  });
  assert.ok(lost, 'WebGL context loss extension required');
  await p.waitForSelector('.model-slot.ready', { state: 'detached' });
  assert.equal(
    await p
      .locator('.piece-fallback')
      .first()
      .evaluate((n) => getComputedStyle(n).visibility),
    'visible'
  );
  await act('seat:2', '.c-plaque');
  await act('seat:5', '.markbase');
  await snap('context-lost');
  assert.equal(await p.locator('.chosen').count(), 3);
  await p.evaluate(() => window.proofLoss.restoreContext());
  await ready();
  await snap('context-restored');
  assert.equal(await p.locator('.chosen').count(), 3);
  r.restored = true;
  const sizes = [
    [390, 844],
    [1440, 900],
    [375, 667],
    [568, 320],
    [820, 1180],
    [667, 375],
    [390, 844],
    [844, 390],
  ];
  for (const [width, height] of sizes) await p.setViewportSize({ width, height });
  await p.waitForTimeout(340);
  await ready();
  r.camera = await p
    .locator('.council')
    .evaluate((e) => getComputedStyle(e).getPropertyValue('--format').trim());
  assert.equal(r.camera, 'wide');
  assert.equal(await p.locator('.chosen').count(), 3);
  await act('settings');
  await act('quality:low');
  await act('close');
  await p.waitForTimeout(100);
  const low = await p.locator('.model-slot canvas').evaluate((c) => c.width);
  await act('settings');
  await act('quality:high');
  await act('close');
  await p.waitForTimeout(100);
  const high = await p.locator('.model-slot canvas').evaluate((c) => c.width);
  assert.ok(high > low);
  r.bufferWidths = { high, low };
  await act('propose');
  await act('ballot');
  await act('pickVote:no');
  await hidden(t);
  await ready();
  assert.equal(await p.locator('.chosen').count(), 3);
  await t.vote(true);
  assert.ok(['mission', 'team'].includes(await t.phase()));
}
async function swipe(t) {
  const { p, r, act, loc } = t;
  const session = await t.ctx.newCDPSession(p);
  const { width, height } = p.viewportSize();
  const inset = { left: 44, right: 44, top: 0, bottom: 21 };
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: inset });
  await t.choose('9-hidden');
  const button = await loc('begin');
  const start = await button.boundingBox();
  r.initialBottom = Math.round(start.y + start.height);
  r.swipes = 0;
  for (let i = 0; i < 5; i++) {
    const box = await button.boundingBox();
    if (box.y >= 0 && box.y + box.height <= height - inset.bottom + 1) break;
    const x = width * 0.56;
    for (let j = 0; j <= 10; j++) {
      const y = height * (0.84 - j * 0.068);
      await session.send('Input.dispatchTouchEvent', {
        type: j ? 'touchMove' : 'touchStart',
        touchPoints: [{ x, y }],
      });
      await p.waitForTimeout(15);
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(380);
    r.swipes++;
  }
  const end = await button.boundingBox();
  r.visibleBottom = Math.round(end.y + end.height);
  assert.ok(
    end.y >= 0 && end.y + end.height <= height - inset.bottom + 1,
    'swipe to start ' + JSON.stringify(r)
  );
  await t.begin();
  await act('settings');
  await act('close');
  for (const s of [0, 2, 5]) await act('seat:' + s, '.markbase');
  await t.snap('safe-' + r.size);
  await act('propose');
  await t.vote(true);
  if ((await t.phase()) === 'mission') await t.vote(true);
  assert.equal(await t.panel(), 'event');
}
async function replaceProjection(t) {
  const { act, p, phase } = t;
  await t.choose('5', 'shared');
  await t.begin();
  async function openPublic() {
    const request = p.waitForEvent('popup', { timeout: 6000 });
    await act('project');
    const cast = await request;
    await cast.locator('.council.cast').waitFor();
    await p.bringToFront();
    return cast;
  }
  const previous = await openPublic();
  await previous.goto('about:blank');
  await p.bringToFront();
  await act('receive');
  await act('nextCard');
  assert.equal(await phase(), 'night');
  const current = await openPublic();
  assert.equal(await previous.locator('.council').count(), 0);
  assert.equal(await current.locator('.c-job,.your-card,.intel').count(), 0);
  await act('exit');
  await act('leave');
  await p.waitForTimeout(150);
  assert.ok(current.isClosed());
  assert.ok(!previous.isClosed());
  await previous.close();
}
async function reload(t) {
  const { act, p, r, panel } = t;
  await t.choose('10', 'shared');
  await t.begin();
  const q = p.waitForEvent('popup');
  await act('project');
  const cast = await q;
  await cast.locator('.council.cast').waitFor();
  await p.bringToFront();
  await act('receive');
  assert.equal(await panel(), 'identity');
  p.on('dialog', (d) => d.accept());
  // The local review deliberately keeps only preferences, not hands or votes.
  const { board, ...render } = await p.evaluate(() => window.proof);
  await p.reload();
  await p.waitForSelector('[data-scene=home]');
  assert.equal(await p.locator('.council,.ticket,.your-card,dialog[open]').count(), 0);
  await p.waitForTimeout(200);
  assert.ok(cast.isClosed());
  assert.deepEqual(r.external, []);
  assert.deepEqual(r.errors, []);
  assert.equal(render.clicks, r.actions);
  r.render = render;
  r.reload = 'home';
}
async function timed(t) {
  const { p, act, r } = t;
  await t.choose('5', 'shared');
  await t.begin();
  if (process.env.REAL_TIMER !== '1') await p.clock.install();
  const started = Date.now();
  await act('receive');
  assert.equal(await t.panel(), 'identity');
  if (process.env.REAL_TIMER === '1') {
    await p.locator('dialog[open]').waitFor({ state: 'detached', timeout: 99000 });
    r.elapsedMs = Date.now() - started;
    assert.ok(r.elapsedMs >= 89000);
  } else {
    await p.clock.fastForward(88000);
    assert.equal(await t.panel(), 'identity');
    await p.clock.fastForward(3000);
    r.simulatedTimer = true;
  }
  assert.equal(await t.panel(), '');
  assert.equal(await p.locator('.your-card,.ticket,dialog>*').count(), 0);
  assert.ok((await p.locator('.move-title').innerText()).includes('1 号'));
}
(async () => {
  const b = await start();
  report.browser = b.version();
  const which = process.argv.slice(2);
  const jobs = [
    ['host', { size: '568x320' }, host],
    ['rematch', { size: '568x320', fallback: true }, rematch],
    ['online', { size: '667x375' }, online],
    ['restore', { size: '844x390', motion: true, scale: 2 }, restore],
    ...sizes.map((size) => ['swipe-' + size, { size, fallback: true }, swipe]),
    ['projection-navigation', { size: '667x375', fallback: true }, replaceProjection],
    ['reload', { size: '667x375' }, reload],
    ['timeout', { size: '568x320', fallback: true }, timed],
  ];
  try {
    for (const [id, options, work] of jobs) {
      if (which.length && !which.includes(id)) continue;
      await run(b, id, options, work);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
