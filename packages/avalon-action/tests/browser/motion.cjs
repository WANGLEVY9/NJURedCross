// Sample raised pieces at the animation apex as well as at rest.
const { instrument } = require('./pixels.cjs');
const { start, setup, hash, sizes, assert, save } = require('./common.cjs');
const report = { hash, cases: [] };
async function sample(b, size, group) {
  const t = await setup(b, { size, motion: true });
  const { act, p, r } = t,
    n = Number.parseInt(group);
  r.traces = [];
  report.cases.push(r);
  try {
    await p.evaluate(instrument);
    await p.evaluate(() => { window.traceSeat = -1; });
    await t.choose(group, 'shared');
    await t.begin();
    for (let i = 0; i < n; i++) {
      await act('receive');
      await act('nextCard');
    }
    await act('skip');
    await act('fastForward');
    for (const leader of [0, 1, 2, 7]) {
      if (leader !== 0) {
        await act('chooseLeader');
        await act('pickPerson:' + leader);
        await act('appoint');
        await p.waitForTimeout(590);
      }
      const targets = leader === 0 ? [1, 2, 6, 7, 8] : [leader, leader === 7 ? 8 : leader + 1];
      for (const seat of targets) {
        await p.evaluate((index) => {
          window.traceSeat = index;
          window.traces = [];
        }, seat);
        await act('seat:' + seat, '.markbase');
        await p.waitForTimeout(460);
        const sample = await p.evaluate((index) => {
          const list = window.traces.map((a) => a[index]).filter(Boolean);
          window.traces = null;
          const tags = [...document.querySelectorAll('.c-plaque')].map((e) => e.getBoundingClientRect());
          const gap = (a, t) => Math.max(t.left - a[2], a[0] - t.right, t.top - a[3], a[1] - t.bottom);
          const near = list.map((a) => Math.min(...tags.map((t, s) => (s === index ? Infinity : gap(a, t)))));
          const end = list.at(-1);
          if (!end) return null;
          return {
            frames: list.length,
            rest: near.at(-1),
            closest: Math.min(...near),
            lift: end[1] - Math.min(...list.map((v) => v[1])),
          };
        }, seat);
        assert.ok(sample && sample.frames >= 1, 'redraw when selected');
        if (sample.rest > 9) assert.ok(sample.frames >= 2 && sample.lift > 0,
          'lift when space permits ' + JSON.stringify({ size, group, leader, seat, ...sample }));
        r.traces.push({ leader: leader + 1, seat: seat + 1, ...sample });
        await act('clear');
      }
    }
    const worst = Math.min(...r.traces.map((x) => x.closest));
    assert.ok(
      r.traces.some((x) => x.lift > 0),
      'at least one animated selection'
    );
    console.log(
      size,
      group,
      'min px',
      worst,
      r.traces.find((x) => x.closest === worst)
    );
    assert.ok(worst >= 0, 'a moving piece covers another nameplate');
    await t.finish();
  } catch (e) {
    r.failure = e.message.slice(0, 300);
    console.error(r.failure);
    process.exitCode = 1;
  } finally {
    await t.ctx.close();
    save('motion', report);
  }
}
(async () => {
  const b = await start();
  report.browser = b.version();
  try {
    for (const size of process.env.PIXEL_SIZES?.split(',') || sizes) {
      for (const group of process.argv.length > 2 ? process.argv.slice(2) : ['10', '9-hidden'])
        await sample(b, size, group);
    }
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
