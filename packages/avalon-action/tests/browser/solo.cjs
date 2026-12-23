// Identical opening deal, seat selection and team order for desktop and touch proofs.
const { start, setup, hash, assert, save, pause } = require('./common.cjs');
const scenarios = [
  ['1440x900', 'auto', 1],
  ['844x390', 'auto', 2],
  ['390x844', 'auto', 2],
  ['667x375', 'low', 2],
  ['568x320', 'fallback', 2],
  ['1440x900', 'low', 1],
  ['844x390', 'fallback', 2],
  ['568x320', 'auto', 2],
  ['390x844', 'low', 2],
];
const report = { hash, cases: [] };
async function game(b, [size, kind, scale]) {
  const t = await setup(b, { size, motion: true, scale, fallback: kind === 'fallback', seed: 8408 });
  const { act, p, panel, phase, seen, snap, r, loc } = t;
  const tag = 'solo-' + size + '-' + kind;
  Object.assign(r, {
    tag,
    scale,
    kind,
    deals: 0,
    votes: 0,
    missions: 0,
    vetoes: 0,
    manualMissions: 0,
    events: 0,
  });
  report.cases.push(r);
  const waitEffects = async () => {
    if (kind !== 'low') await p.waitForTimeout(560);
  };
  const stats = async () =>
    p.evaluate(() => {
      const canvas = document.querySelector('.model-slot canvas');
      const { frames, knights, pieces, board } = window.proof;
      return {
        frames,
        knights,
        pieces,
        buffer: document.querySelector('.model-slot.ready') ? [canvas.width, canvas.height] : null,
        dpr: devicePixelRatio,
        last: board.at(-1) || 0,
      };
    });
  try {
    await t.choose('10');
    if (kind === 'low') {
      await act('settings');
      await act('quality:low');
      assert.equal(await (await loc('quality:low')).getAttribute('aria-pressed'), 'true');
      await act('close');
      r.quality = 'low';
    }
    await t.begin();
    const prefs = await p.evaluate(() => JSON.parse(localStorage.getItem('avalon-table-art-proof-08')));
    assert.equal(prefs.quality, r.quality);
    assert.equal(
      prefs.reduce ?? (await p.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)),
      false
    );
    assert.equal(await p.locator('.av-low').count(), Number(kind === 'low'));
    await waitEffects();
    const pre = await stats();
    await act('seat:2', '.markbase');
    await waitEffects();
    const one = await stats();
    r.selectionFrames = one.frames - pre.frames;
    r.buffer = one.buffer;
    r.dpr = one.dpr;
    if (kind === 'auto') assert.ok(r.selectionFrames > 1, 'animated selection');
    else assert.equal(r.selectionFrames, kind === 'low' ? 1 : 0);
    await act('clear');
    await waitEffects();
    let finished = false;
    for (let i = 0; i < 48; i++) {
      const state = await phase();
      if (state === 'over') {
        finished = true;
        break;
      }
      if (state === 'team') {
        if (await seen('autoTeam')) await act('autoTeam');
        else {
          const n = Number(await p.locator('.move-title b').innerText());
          const players = [0, 2, 5, 3, 7].slice(0, n);
          for (const seat of players) await act('seat:' + seat);
          if (!r.deals) {
            await waitEffects();
            await p.mouse.move(1, 1);
            await pause(p);
            r.opening = await p.locator('.council').evaluate((e) => ({
              leader: e.querySelector('.leader').dataset.seat,
              team: [...e.querySelectorAll('.chosen')].map((q) => q.dataset.seat),
              count: e.querySelectorAll('.place').length,
              mission: e.querySelector('.milestone.current').getAttribute('aria-label'),
              message: e.querySelector('.line-words').textContent,
              chosen: e.querySelector('.move-text').textContent,
              score: [...e.querySelectorAll('.c-score .holes')].map((q) => q.getAttribute('aria-label')),
            }));
            assert.deepEqual(r.opening.team, ['0', '2', '5']);
            assert.equal(r.opening.leader, '0');
            const start = await stats();
            await snap(tag + '-team', 340);
            const end = await stats();
            r.idleFrames = end.frames - start.frames;
            assert.equal(r.idleFrames, 0, 'table must sleep between actions');
            await act('history');
            await act('record:seat');
            await act('notes');
            await act('mark:2');
            await act('cover');
            assert.equal(await panel(), 'history');
            await act('close');
            assert.equal(await p.locator('.name-mark,.intel,.your-card').count(), 0);
            await act('hints');
            await act('close');
            assert.equal(await p.locator('.chosen').count(), 3);
          }
          await act('propose');
        }
        r.deals++;
      } else if (state === 'vote') {
        if (!r.votes) await snap(tag + '-vote');
        await t.vote(true);
        r.votes++;
      } else if (state === 'mission') {
        if (!r.missions) await snap(tag + '-mission');
        if (await seen('resolve')) await act('resolve');
        else {
          await t.vote(true);
          r.manualMissions++;
        }
        r.missions++;
      } else if (state === 'assassination') {
        if (await seen('botAccuse')) await act('botAccuse');
        else {
          await act('suspect');
          const id = await p
            .locator('dialog [data-do^="pickPerson:"]:enabled')
            .first()
            .getAttribute('data-do');
          await act(id);
          await act('makeAccusation');
        }
      } else throw new Error(state);
      if ((await panel()) === 'event') {
        r.events++;
        const title = await p.locator('dialog h2').innerText();
        if (title.includes('否决')) r.vetoes++;
        if (r.missions === 1 && !title.includes('否决'))
          await snap(tag + '-reveal', kind === 'low' ? 80 : 1300);
        await act('proceed');
        await waitEffects();
      }
    }
    assert.ok(finished, 'game must finish');
    assert.ok(r.missions >= 3 && r.missions <= 5 && r.manualMissions > 0);
    assert.equal(r.events, r.missions + r.vetoes);
    assert.equal(await panel(), 'recap');
    assert.equal(await p.locator('.shown-player').count(), 10);
    assert.equal(await p.locator('.journal-vote').count(), r.deals);
    r.winner = await p.locator('.final-banner h3').innerText();
    await act('close');
    assert.equal(await p.locator('.c-job').count(), 10);
    await snap(tag + '-end', 200);
    await act('recap');
    await act('again');
    assert.equal(await panel(), 'ready');
    assert.equal(
      await p
        .locator('.c-job,.shown-player,.name-mark,.intel,.your-card,.ticket,.chosen,.c-voted,.milestone.done')
        .count(),
      0
    );
    await act('reveal');
    await act('cover');
    await act('exit');
    await act('leave');
    assert.equal(await p.locator('.council').count(), 0);
    await t.finish();
    console.log(
      tag,
      'ok',
      r.buffer,
      r.selectionFrames,
      'draws for selection',
      r.deals,
      'teams',
      r.missions,
      'missions',
      r.winner
    );
  } catch (e) {
    console.error(tag, e.stack.slice(0, 410));
    r.failure = e.message.slice(0, 240);
    if (!(await p.locator('dialog[open][data-secret]').count())) await snap(tag + '-error').catch(() => {});
    process.exitCode = 1;
  } finally {
    await t.ctx.close();
    save('solo', report);
  }
}
(async () => {
  const b = await start();
  report.browser = b.version();
  try {
    const which = process.argv.slice(2).map(Number);
    for (const [i, s] of scenarios.entries()) if (!which.length || which.includes(i)) await game(b, s);
    for (const r of report.cases) assert.deepEqual(r.opening, report.cases[0].opening, 'same table state');
    report.identicalOpening = true;
    save('solo', report);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
