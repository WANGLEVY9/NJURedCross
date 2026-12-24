// Independent cold launches. No initialization scripts, seeded random, patched APIs or imported game state.
const { start, hash, url, assert, save, selector } = require('./common.cjs');
const report = { hash, cases: [] };
const all = [
  ['1440x900', 'auto', '9-rumor'],
  ['667x375', 'low', '9-hidden'],
  ['568x320', 'disabled', '10'],
  ['844x390', 'software', '10'],
];
async function play(size, mode, group) {
  const [width, height] = size.split('x').map(Number),
    touch = height < 500;
  const args =
    mode === 'disabled'
      ? ['--disable-webgl']
      : mode === 'software'
        ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : [];
  const b = await start(args);
  const r = {
    size,
    mode,
    group,
    actions: 0,
    teams: 0,
    votes: 0,
    missions: 0,
    errors: [],
    external: [],
    warnings: [],
  };
  report.cases.push(r);
  report.browser = b.version();
  try {
    const p = await b.newPage({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
      offline: true,
      locale: 'zh-CN',
      acceptDownloads: false,
    });
    p.setDefaultTimeout(7000);
    p.on('pageerror', (e) => r.errors.push(e.message.slice(0, 140)));
    p.on('console', (m) => {
      if (m.type() === 'error') r.errors.push(m.text().slice(0, 160));
      if (m.type() === 'warning') r.warnings.push(m.text().slice(0, 160));
    });
    p.on('request', (req) => {
      if (req.url() !== url && !/^(data:|blob:|about:)/.test(req.url()))
        r.external.push(req.url().slice(0, 100));
    });
    await p.goto(url);
    await p.evaluate(() => document.fonts.ready);
    const modal = () => p.locator('dialog[open]').count();
    const has = async (a) => Boolean(await p.locator('.av-stage ' + selector(a) + ':enabled').count());
    const act = async (a) => {
      const el = p.locator(((await modal()) ? 'dialog[open] ' : '.av-stage ') + selector(a)).first();
      if (touch) await el.tap();
      else await el.click();
      r.actions++;
    };
    const vote = async () => {
      await act('ballot');
      await act('pickVote:yes');
      await act('castVote');
      assert.equal(await p.locator('.ticket').count(), 0);
    };
    await act('start:solo');
    await act('size:' + parseInt(group));
    if (group === '9-hidden') await act('version:hidden');
    if (mode === 'low') {
      await act('settings');
      await act('quality:low');
      await act('close');
    }
    await act('begin');
    await act('reveal');
    await act('cover');
    if (mode !== 'disabled') await p.waitForSelector('.model-slot.ready');
    r.renderer = await p.evaluate(() => {
      const gl = document.querySelector('.model-slot canvas')?.getContext('webgl2');
      if (!gl) return null;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'WebGL2';
    });
    assert.equal(Boolean(r.renderer), mode !== 'disabled');
    if (mode === 'disabled') {
      assert.equal(await p.locator('.model-slot.ready').count(), 0);
      assert.equal(await p.locator('.piece-fallback:visible').count(), parseInt(group));
    }
    if (mode === 'software') assert.match(r.renderer, /swiftshader/i);
    if (mode === 'low') assert.equal(await p.locator('.av-low').count(), 1);
    for (let i = 0; i < 48; i++) {
      const phase = await p
        .locator('.council')
        .evaluate((e) => [...e.classList].find((s) => s.startsWith('phase-')).slice(6));
      if (phase === 'over') break;
      if (phase === 'team') {
        if (await has('autoTeam')) await act('autoTeam');
        else {
          const n = Number(await p.locator('.move-title b').innerText());
          for (let j = 0; j < n; j++) await act('seat:' + j);
          await act('propose');
        }
        r.teams++;
      } else if (phase === 'vote') {
        await vote();
        r.votes++;
      } else if (phase === 'mission') {
        if (await has('resolve')) await act('resolve');
        else await vote();
        r.missions++;
      } else if (phase === 'assassination') {
        if (await has('botAccuse')) await act('botAccuse');
        else {
          await act('suspect');
          await act(await p.locator('dialog .av-person:enabled').first().getAttribute('data-do'));
          await act('makeAccusation');
        }
      } else throw Error('Unexpected phase ' + phase);
      if (await p.locator('dialog[open][data-panel=event]').count()) await act('proceed');
    }
    assert.equal(await p.locator('.phase-over').count(), 1);
    assert.ok(r.missions >= 3 && r.missions <= 5);
    assert.equal(await p.locator('.shown-player').count(), parseInt(group));
    r.winner = await p.locator('.final-banner h3').innerText();
    await act('again');
    assert.equal(await p.locator('dialog[open][data-panel=ready]').count(), 1);
    assert.equal(await p.locator('.shown-player,.ticket,.c-job,.intel').count(), 0);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.external, []);
    r.passed = true;
    console.log(size, mode, r.winner, r.actions, r.missions, r.renderer);
  } catch (e) {
    console.error(size, mode, e.message.slice(0, 400));
    r.failure = e.message.slice(0, 400);
    process.exitCode = 1;
  } finally {
    await b.close();
    save('cold-start', report);
  }
}
(async () => {
  for (const s of all) if (process.argv.length < 3 || process.argv.slice(2).includes(s[1])) await play(...s);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
