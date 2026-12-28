// Pass-and-play and projection. No connection, game-state injection or saved player secrets.
const { start, setup, hash, assert, save, pause, path, out, selector } = require('./common.cjs');
const { metrics, readAtlas, sheetMetrics } = require('./measure.cjs');
const scenarios = [
  ['9-rumor', '568x320', 'auto', [0, 1, 0, 1], 'hit'],
  ['9-hidden', '667x375', 'low', [0, 1, 1, 2], 'fail'],
  ['10', '844x390', 'auto', [0, 1, 0, 2, 0], 'miss'],
  ['5', '568x320', 'fallback', [1, 0, 1, 1, 0], 'miss'],
  ['6', '390x844', 'auto', [1, 0, 0, 1], 'hit'],
  ['7', '320x568', 'low', [1, 0, 1, 2], 'fail'],
  ['8', '1440x900', 'auto', [0, 0, 1, 2, 1], 'fail'],
  ['10', '568x320', 'fallback', [0, 1, 0, 1], 'hit'],
  ['9-hidden', '568x320', 'auto', [1, 0, 0, 2, 0], 'miss'],
  ['9-rumor', '667x375', 'low', [1, 0, 1, 2], 'fail'],
  ['10', '667x375', 'auto', [0, 1, 1, 1, 0], 'miss'],
  ['9-rumor', '844x390', 'fallback', [1, 0, 1, 1, 1], 'fail'],
  ['9-hidden', '844x390', 'auto', [1, 0, 0, 1], 'hit'],
];
const report = { hash, cases: [] };
const rosterSize = [2, 2, 3, 3, 4, 4];
const privateParts =
  '.your-card,.your-info,.ticket,.intel,.paper-face,.shown-roles,.av-person,[data-field="unlock"],.name-mark';
const privateTokens =
  /确认封票|是否同意这支队伍|本次只能提交|任意一张任务牌|仅 \d+ 号查看|你的线索|本局提示|仅供不参赛|pickVote:|castVote|nextCard|自定四位数字/;
const publicHtml = async (page) => page.locator('.council').evaluate((el) => el.outerHTML);
const ax = async (page) => page.locator('body').ariaSnapshot({ timeout: 5000 });
async function sealed(t, cast, { end = false } = {}) {
  const { p, r } = t;
  for (const screen of [p, cast]) {
    const count = await screen
      .locator(privateParts + (end ? '' : ',.c-job,.place.guard,.place.threat'))
      .count();
    assert.equal(count, 0, 'private element on a public screen');
    const text = await ax(screen);
    assert.ok(!privateTokens.test(text), 'private accessibility text after handoff');
    const html = await publicHtml(screen);
    assert.ok(!privateTokens.test(html), 'private markup after handoff');
  }
  assert.equal(await p.locator('dialog[open],dialog>*,[data-secret]').count(), 0);
  assert.equal(await cast.locator('dialog,button:enabled').count(), 0);
  r.sealedChecks++;
}
async function history(t, cast, expectedProposals, done, activeCount) {
  const { act, p, r } = t;
  const before = await publicHtml(cast);
  await act('history');
  assert.equal(await t.panel(), 'history');
  if (await p.locator('dialog .seat-matrix').count()) await act('record:round');
  const lines = await p.locator('dialog .journal-vote').allInnerTexts();
  assert.equal(lines.length, expectedProposals + Number(activeCount !== undefined), 'proposal log count');
  if (activeCount !== undefined) {
    assert.ok(lines.at(-1).includes('已投 ' + activeCount));
    assert.ok(!/同意|反对/.test(lines.at(-1)));
  }
  assert.equal(await p.locator('dialog .journal-round .av-badge').count(), done);
  assert.ok(!privateTokens.test(await p.locator('dialog').evaluate((e) => e.innerHTML)));
  await act('record:seat');
  assert.equal(await p.locator('dialog .seat-matrix tbody tr').count(), parseInt(r.group));
  assert.equal(await p.locator('dialog .name-mark,dialog .ticket,dialog .paper-face').count(), 0);
  await act('record:round');
  await act('close');
  assert.ok((await publicHtml(cast)) === before, 'history cannot change public view');
  r.historyChecks++;
}
async function shared(b, scenario, index) {
  const [group, size, kind, plan, result] = scenario;
  const n = parseInt(group),
    hand = group === '9-hidden' ? 3 : rosterSize[n - 5];
  const t = await setup(b, {
    size,
    quality: kind === 'low' ? 'low' : 'auto',
    fallback: kind === 'fallback',
    motion: index === 2 || index === 6,
    seed: 8408 + index,
  });
  const { p, r, act, phase, loc, panel, snap } = t;
  const id = 'shared-' + group + '-' + size;
  Object.assign(r, {
    id,
    sealedChecks: 0,
    historyChecks: 0,
    night: 0,
    handoffs: 0,
    ballots: 0,
    missionCards: 0,
    proposals: 0,
    rounds: [],
    vetoes: 0,
  });
  report.cases.push(r);
  let cast, otherTab;
  const equalProjection = async (before) =>
    assert.ok((await publicHtml(cast)) === before, 'projection changed during a private action');
  const snapshot = async (name) => {
    await snap(id + '-' + name, r.motion ? 560 : 20);
  };
  const switchAway = async () => {
    const previous = await p.evaluate(() => window.observedBlur);
    await otherTab.bringToFront();
    await p.waitForFunction(
      (n) => window.observedBlur > n && !document.querySelector('dialog[open]'),
      previous,
      { polling: 50, timeout: 4000 }
    );
    r.focusCovers = (r.focusCovers || 0) + 1;
    await p.bringToFront();
    assert.equal(await panel(), '');
    await sealed(t, cast);
  };
  try {
    await p.evaluate(readAtlas);
    await t.choose(group, 'shared');
    await t.begin();
    const wait = p.waitForEvent('popup', { timeout: 7000 });
    await act('project');
    cast = await wait;
    await cast.locator('.council.cast').waitFor();
    await cast.evaluate(() => document.fonts.ready);
    await cast.evaluate(() => {
      window.projectionMutations = 0;
      window.rootReplacements = 0;
      const mount = document.querySelector('.av-stage');
      new MutationObserver((records) => {
        window.projectionMutations += records.length;
        window.rootReplacements += records.filter((record) => record.target === mount).length;
      }).observe(mount, { subtree: true, attributes: true, childList: true, characterData: true });
    });
    const mutations = () => cast.evaluate(() => window.projectionMutations);
    r.privateChanges = 0;
    assert.ok(await cast.evaluate(() => opener === null));
    assert.ok(
      await cast.evaluate(async () => {
        for (const s of ['.model-slot', '.mini-chief', '.turned-pawn']) {
          const im = new Image();
          im.src = getComputedStyle(document.querySelector(s)).backgroundImage.slice(5, -2);
          await im.decode();
          if (im.naturalWidth < 100) return false;
        }
        return true;
      })
    );
    // A separate popup can stay focused in headless Edge. Switch tabs in the
    // same window, keep checking the public popup independently.
    otherTab = await t.ctx.newPage();
    await p.bringToFront();
    // Playwright normally keeps all pages focused. Let Edge dispatch its own blur.
    const session = await t.ctx.newCDPSession(p);
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
    await p.evaluate(() => {
      window.observedBlur = 0;
      window.addEventListener('blur', (e) => {
        if (e.isTrusted) window.observedBlur++;
      });
    });
    const first = await publicHtml(cast);
    const roles = [],
      threats = [],
      guards = [];
    for (let s = 0; s < n; s++) {
      assert.ok((await p.locator('.move-title').innerText()).includes(s + 1 + ' 号'));
      await act('receive');
      if (!s) {
        await switchAway();
        await equalProjection(first);
        await act('receive');
      }
      assert.equal(await panel(), 'identity');
      assert.equal(await p.locator('.your-card img').count(), 1);
      assert.ok(
        await p.locator('.your-card img').evaluate((im) => im.decode().then(() => im.naturalWidth > 0))
      );
      assert.equal(await p.locator('dialog [aria-live]:not([aria-live=off]) .your-card').count(), 0);
      const card = await p.locator('.your-card h2').innerText();
      roles.push(card);
      ((await p.locator('.your-card .threat').count()) ? threats : guards).push(s);
      await equalProjection(first);
      assert.ok(!(await ax(cast)).includes(card));
      const sheet = await p.evaluate(sheetMetrics);
      const last = sheet.controls.at(-1);
      if (!last || last[3] < 0 || last[4] < 0) throw Error('cover outside sheet ' + JSON.stringify(sheet));
      await act('nextCard');
      await sealed(t, cast);
      r.handoffs++;
      if (s < n - 1) {
        await equalProjection(first);
        assert.equal(await mutations(), 0, 'no public update during handoff');
      }
      if (s === 0) await snapshot('covered');
    }
    assert.equal(threats.length, hand);
    assert.equal(roles.includes('谣言传播者'), group === '9-rumor' || group === '10');
    const expert = roles.indexOf('疾控专家'),
      accuser = roles.indexOf('高危行为者');
    assert.ok(expert >= 0 && accuser >= 0);
    for (const name of ['威胁阵营互认', '疾控专家辨威胁', '红会负责人辨双人', '天亮']) {
      for (const page of [p, cast]) assert.equal(await page.locator('.move-title').innerText(), name);
      await act('dawn');
      r.night++;
    }
    assert.equal(await phase(), 'team');
    await act('chooseLeader');
    await act('pickPerson:4');
    await act('appoint');
    assert.equal(await p.locator('.leader').getAttribute('data-seat'), '4');
    if (r.motion) await p.waitForTimeout(590);
    const firstLeader = 4;
    let passed = 0,
      failed = 0;
    while (r.rounds.length < plan.length) {
      assert.equal(await phase(), 'team');
      const round = r.rounds.length;
      const veto = r.proposals < 2,
        forced = r.proposals === 2;
      const needed = Number(await p.locator('.move-title b').innerText());
      assert.equal(
        needed,
        [
          [2, 3, 2, 3, 3],
          [2, 3, 4, 3, 4],
          [2, 3, 4, 4, 4],
          [3, 4, 4, 5, 5],
        ][Math.min(3, n - 5)][round]
      );
      assert.equal(
        await p.locator('.leader').getAttribute('data-seat'),
        String((firstLeader + r.proposals) % n)
      );
      assert.equal(await p.locator('.rejects .filled').count(), veto ? r.proposals : 0);
      const original = await publicHtml(cast);
      const version = await mutations();
      const team = [...threats.slice(0, Math.min(2, needed - 1)), ...guards, ...threats.slice(2)].slice(
        0,
        needed
      );
      if (veto && n > 6) {
        team[0] = 4;
        if (new Set(team).size < needed)
          team[0] = Array.from({ length: n }, (_, j) => j).find((j) => !team.includes(j));
      }
      if (!r.proposals) {
        await act('seat:0');
        await act('clear');
        await equalProjection(original);
      }
      for (const a of team) await act('seat:' + a);
      await equalProjection(original);
      r.privateChanges += (await mutations()) - version;
      assert.equal(r.privateChanges, 0, 'draft does not redraw public screen');
      if (forced) {
        assert.ok((await p.locator('.move-line').innerText()).includes('免表决'));
        assert.ok((await p.locator('.desk-status').innerText()).includes('直接通过'));
        await snapshot('forced');
      }
      await act('propose');
      assert.equal(await phase(), forced ? 'mission' : 'vote');
      assert.equal(await cast.locator('.place.chosen').count(), needed);
      if (!forced) {
        for (let s = 0; s < n; s++) {
          const before = await publicHtml(cast);
          const beforeAX = await ax(cast);
          assert.equal(await p.locator('.c-voted').count(), s);
          assert.equal(await cast.locator('.c-voted').count(), s);
          assert.ok((await p.locator('.tally-now').innerText()).includes(s + '/' + n));
          assert.ok(!/\d+ 同意 [·/] \d+ 反对|确认封票|我的身份/.test(beforeAX));
          if (s === 0 && !r.proposals) {
            await act('ballot');
            await act('pickVote:no');
            await equalProjection(before);
            await switchAway();
            await equalProjection(before);
          }
          await act('ballot');
          assert.equal(await panel(), 'ballot');
          assert.ok(await (await loc('castVote')).isDisabled());
          assert.equal(await p.locator('.ticket[aria-pressed=true]').count(), 0);
          const yes = veto ? s < Math.floor(n / 2) : s <= Math.floor(n / 2);
          await act(yes ? 'pickVote:yes' : 'pickVote:no');
          await equalProjection(before);
          assert.equal(await ax(cast), beforeAX);
          await act('castVote');
          r.ballots++;
          if (s < n - 1) {
            await sealed(t, cast);
            if (s === n - 2 && r.proposals === 0) {
              await snapshot('locks');
              if (['568x320', '667x375', '844x390'].includes(size)) {
                const info = await p.evaluate(metrics);
                assert.deepEqual(info.issues, []);
                r.lockGap = info.min['c-votedToPlaque'].value;
              }
              await cast.screenshot({ path: path.join(out, id + '-public.png') });
              await p.bringToFront();
              await history(t, cast, 0, 0, n - 1);
            }
          }
        }
      }
      r.proposals++;
      if (veto) {
        assert.equal(await panel(), 'event');
        assert.equal(await p.locator('dialog h2').innerText(), '组队被否决');
        assert.ok(
          (await p.locator('dialog p').innerText()).includes(
            Math.floor(n / 2) + ' 同意 · ' + Math.ceil(n / 2) + ' 反对'
          )
        );
        assert.equal(await cast.locator('.c-voted,.place.chosen').count(), 0);
        await act('proceed');
        r.vetoes++;
        continue;
      }
      assert.equal(await phase(), 'mission');
      assert.equal(await p.locator('.c-voted').count(), 0);
      if (forced) assert.ok((await p.locator('.move-line').innerText()).includes('直接通过'));
      if (round === 3) {
        assert.ok((await p.locator('.move-text').innerText()).includes('两张失败票'));
        await snapshot('fourth');
      }
      const failures = plan[round];
      for (let m = 0; m < needed; m++) {
        const seat = team[m],
          bad = threats.includes(seat),
          fail = m < failures;
        assert.ok(!fail || bad, 'failure only from threat');
        const before = await publicHtml(cast);
        const beforeAX = await ax(cast);
        assert.ok((await p.locator('.tally-now').innerText()).includes(m + '/' + needed));
        assert.equal(await cast.locator('.c-voted').count(), 0);
        await act('ballot');
        assert.ok((await p.locator('dialog .privacy-top').innerText()).startsWith(seat + 1 + ' 号'));
        assert.equal(await (await loc('pickVote:no')).isDisabled(), !bad);
        if (!m && !round) {
          await act('pickVote:no');
          await switchAway();
          await equalProjection(before);
          await act('ballot');
          assert.ok(await (await loc('castVote')).isDisabled());
        }
        await act('pickVote:' + (fail ? 'no' : 'yes'));
        await equalProjection(before);
        assert.equal(await ax(cast), beforeAX);
        await act('castVote');
        r.missionCards++;
        if (m < needed - 1) {
          await sealed(t, cast);
          if (!m && !round) await history(t, cast, r.proposals, round);
        }
      }
      const success = failures < (round === 3 ? 2 : 1);
      if (success) passed++;
      else failed++;
      assert.equal(await panel(), 'event');
      assert.equal(await p.locator('dialog h2').innerText(), success ? '任务成功' : '任务失败');
      assert.ok((await p.locator('dialog p').innerText()).includes('收到 ' + failures + ' 张失败票'));
      if (round === 3) await snap(id + '-outcome', r.motion ? 1300 : 0);
      await act('proceed');
      r.rounds.push({ round: round + 1, needed, failures, success });
      if (r.motion) await p.waitForTimeout(540);
      assert.equal(await p.locator('.success .holes .filled').count(), passed);
      assert.equal(await p.locator('.failure .holes .filled').count(), failed);
      if (failed !== 3) {
        await sealed(t, cast);
        await history(t, cast, r.proposals, round + 1);
      }
    }
    if (result !== 'fail') {
      assert.equal(await phase(), 'assassination');
      assert.equal(passed, 3);
      const target = result === 'hit' ? expert : guards.find((s) => s !== expert);
      const original = await publicHtml(cast);
      await snapshot('accusation');
      await act('suspect');
      assert.ok(await (await loc('pickPerson:' + accuser)).isDisabled());
      await act('pickPerson:' + target);
      await equalProjection(original);
      await switchAway();
      await equalProjection(original);
      await act('suspect');
      assert.ok(await (await loc('makeAccusation')).isDisabled());
      await act('pickPerson:' + target);
      await act('makeAccusation');
    } else assert.equal(failed, 3);
    assert.equal(await phase(), 'over');
    assert.equal(await panel(), 'recap');
    assert.equal(await p.locator('.shown-player').count(), n);
    assert.equal(await p.locator('.journey .journal-vote').count(), r.proposals);
    assert.equal(await p.locator('.journey .journal-round').count(), plan.length);
    assert.equal(await p.locator('.journey').getByText('直接通过', { exact: true }).count(), 1);
    const winner = result === 'miss' ? 'guard' : 'threat';
    assert.equal(await p.locator('.final-banner.' + winner).count(), 1);
    r.result = result;
    r.winner = winner;
    await act('close');
    await snapshot('end');
    for (const screen of [p, cast]) assert.equal(await screen.locator('.c-job').count(), n);
    assert.equal(await cast.locator('button:enabled').count(), 0, 'spectators cannot act during recap');
    r.rootReplacements = await cast.evaluate(() => window.rootReplacements);
    assert.equal(r.rootReplacements, 0);
    await act('recap');
    await act('again');
    await sealed(t, cast);
    assert.equal(await phase(), 'night');
    assert.equal(await p.locator('.dealing').count(), 1);
    assert.equal(await p.locator('.c-voted,.place.chosen,.c-job,.journal-vote').count(), 0);
    await act('exit');
    await act('leave');
    await p.waitForTimeout(120);
    assert.ok(cast.isClosed(), 'projection must close when leaving');
    await t.finish();
    console.log(
      id,
      'ok',
      r.actions,
      r.result,
      r.sealedChecks,
      'privacy checks',
      r.focusCovers,
      'trusted blur'
    );
  } catch (e) {
    console.error(id, e.stack.slice(0, 520));
    r.failure = e.stack.slice(0, 520);
    if (!(await p.locator('dialog[open][data-secret]').count())) await snap(id + '-error').catch(() => {});
    process.exitCode = 1;
  } finally {
    await t.ctx.close();
    save('shared', report);
  }
}
(async () => {
  const b = await start();
  report.browser = b.version();
  try {
    const which = process.argv.slice(2).map(Number);
    for (const [i, scenario] of scenarios.entries())
      if (!which.length || which.includes(i)) await shared(b, scenario, i);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
