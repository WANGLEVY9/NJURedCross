// Real touchscreen events on the standalone file. No DOM click shortcut or injected game state.
const { start, setup, hash, sizes, groups, assert, save, pause } = require('./common.cjs');
const { readAtlas, metrics, sheetMetrics } = require('./measure.cjs');
const before = process.env.BASELINE === '1';
const kinds = process.argv.slice(2);
const report = { hash, cases: [] };
async function test(browser, group, size, kind) {
  const t = await setup(browser, {
    size,
    fallback: kind === 'fallback',
    quality: kind === 'low' ? 'low' : 'auto',
    scale: 1,
  });
  const { r, p, act, snap, panel, loc, phase, seen } = t;
  report.cases.push(r);
  const id = [group, size, kind].join('-');
  r.sheets = [];
  r.points = [];
  const sheet = async (name, record = false) => {
    await pause(p);
    const data = await p.evaluate(sheetMetrics);
    r.sheets.push({ name, ...data });
    if (record) await snap(id + '-' + name);
    if (!before && ['ready', 'identity', 'ballot', 'event'].includes(data.panel)) {
      for (const [a, , h, above, below] of data.controls) {
        assert.ok(h >= 36 && above >= 2 && below >= 2, 'visible action ' + [id, a, h, above, below]);
      }
    }
  };
  const geom = async (name, record = false) => {
    await pause(p);
    const m = await p.evaluate(metrics);
    r.points.push({ name, ...m });
    if (record) await snap(id + '-' + name);
    if (!before) {
      assert.ok(m.min.gearTop.value >= 3.9 && m.min.gearRight.value >= 11.9, 'settings edge ' + id);
      assert.ok(m.min.gearHeight.value >= 31.9, 'settings height ' + id);
      assert.ok(m.min.pawnToPlaque.value >= 1.5 && m.min.knightToPlaque.value >= 1.5, 'art separation ' + id);
      assert.ok(
        m.min.betweenSeats.value >= 1,
        'seat spacing ' + id + ' ' + JSON.stringify(m.min.betweenSeats)
      );
      assert.equal(m.issues.length, 0, JSON.stringify(m.issues));
    }
  };
  try {
    await p.evaluate(readAtlas);
    await t.choose(group);
    if (before && size === '568x320') await snap(id + '-setup');
    await act('begin');
    await t.ready();
    assert.equal(await panel(), 'ready');
    await sheet('ready');
    await act('reveal');
    await sheet('identity');
    await act('cover');
    assert.equal(await p.locator('.your-card').count(), 0);
    assert.equal(await phase(), 'team');
    assert.ok(await seen('seat:0'));
    await geom('empty');
    await act('settings');
    assert.equal(await panel(), 'settings');
    await sheet('settings', before && group === '10');
    await act('close');
    assert.ok(await (await loc('propose')).isDisabled());
    for (let j = 0; j < parseInt(group); j++) {
      await act('seat:' + j, '.markbase');
      assert.equal(await p.locator('.place.chosen').getAttribute('data-seat'), String(j));
      await act('seat:' + j, '.c-plaque');
      assert.equal(await p.locator('.place.chosen').count(), 0);
    }
    await act('seat:0');
    await act('seat:1');
    await act('clear');
    assert.equal(await p.locator('.place.chosen').count(), 0);
    assert.ok(await (await loc('propose')).isDisabled());
    for (const j of [0, 2, 5]) await act('seat:' + j);
    assert.ok(await seen('propose'));
    await geom('team', true);
    await act('propose');
    assert.equal(await phase(), 'vote');
    await geom('vote');
    await act('ballot');
    assert.equal(await panel(), 'ballot');
    await act('pickVote:no');
    await act('cover');
    assert.equal(await panel(), '');
    assert.equal(await p.locator('.ticket,.c-voted').count(), 0);
    await act('ballot');
    assert.ok(await (await loc('castVote')).isDisabled());
    await act('pickVote:yes');
    await sheet('ballot', group === '10');
    await act('castVote');
    if ((await panel()) === 'event') {
      await sheet('rejected');
      await act('proceed');
      for (let i = 0; i < 8 && !((await phase()) === 'mission' && (await seen('ballot'))); i++) {
        if ((await phase()) === 'team' && (await seen('autoTeam'))) await act('autoTeam');
        if ((await phase()) === 'vote') await t.vote(true);
        if ((await phase()) === 'mission' && (await seen('resolve'))) await act('resolve');
        if ((await panel()) === 'event') await act('proceed');
      }
    }
    assert.equal(await phase(), 'mission');
    assert.ok(await seen('ballot'));
    await geom('mission');
    await act('ballot');
    assert.ok((await p.locator('dialog h2').innerText()).includes('任务'));
    await act('pickVote:yes');
    await sheet('task', group === '10');
    await act('castVote');
    assert.equal(await panel(), 'event');
    await sheet('event', group === '10');
    await act('proceed');
    assert.equal(await phase(), 'team');
    await geom('next');
    await t.finish();
    console.log(
      id,
      'ok',
      r.actions,
      r.points[0].issues,
      r.sheets.map((s) => s.panel + '=' + s.scroll).join(' ')
    );
  } catch (e) {
    r.failure = e.message.slice(0, 380);
    await snap(id + '-error').catch(() => {});
    console.error(id, r.failure);
    process.exitCode = 1;
  } finally {
    await t.ctx.close();
    save('touch', report);
  }
}
(async () => {
  const browser = await start();
  report.browser = browser.version();
  try {
    for (const kind of kinds.length ? kinds : ['fallback', 'auto', 'low']) {
      for (const size of sizes) for (const group of groups) await test(browser, group, size, kind);
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
