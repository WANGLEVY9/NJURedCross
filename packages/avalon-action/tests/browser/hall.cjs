const { start, setup, pause, save, hash, assert } = require('./common.cjs');
(async () => {
  const b = await start();
  const report = { hash, browser: b.version(), cases: [] };
  try {
    const t = await setup(b, { size: '1440x900', scale: 1 }),
      { act, p, snap } = t;
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(400);
    for (const size of [
      '1440x900',
      '390x844',
      '568x320',
      '667x375',
      '844x390',
      '320x568',
      '375x667',
      '1280x720',
      '1024x768',
      '768x1024',
      '900x900',
      '2560x1080',
      '412x915',
      '1920x1080',
      '540x720',
      '1366x768',
    ]) {
      const [width, height] = size.split('x').map(Number);
      await p.setViewportSize({ width, height });
      await pause(p);
      await snap(size + '-hall', 60);
      const info = await p.evaluate(() => {
        const scene = document.querySelector('.av-landscape'),
          r = scene.getBoundingClientRect(),
          st = getComputedStyle(scene);
        const cover = st.backgroundSize === 'cover',
          k = Math.max(r.width / 1344, r.height / 756),
          w = cover ? k * 1344 : r.width,
          h = cover ? k * 756 : r.height;
        const x = r.x + ((r.width - w) * parseFloat(st.backgroundPositionX)) / 100,
          y = r.y + ((r.height - h) * parseFloat(st.backgroundPositionY)) / 100;
        const safe = [x + (763 * w) / 1344, y + (140 * h) / 756, x + (944 * w) / 1344, y + (246 * h) / 756];
        const hit = [...document.querySelectorAll('.av-stage button')]
          .filter((e) => e.offsetWidth)
          .every((e) => {
            const r = e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          });
        const controls = [
          ...document.querySelectorAll(
            '.av-stage button:not(.hall-piece),.inspect-label,.hall-title,.hall-kicker,.hall-id'
          ),
        ]
          .filter((e) => e.offsetWidth)
          .map((e) => e.getBoundingClientRect());
        const intersect = controls.some(
          (a) =>
            Math.min(a.right, safe[2]) > Math.max(a.left, safe[0]) &&
            Math.min(a.bottom, safe[3]) > Math.max(a.top, safe[1])
        );
        return {
          cover,
          hit,
          left: Math.floor(x),
          right: Math.ceil(x + w - innerWidth),
          tower: safe.map(Math.round),
          intersect,
          margin: Math.round(Math.min(safe[0], safe[1], innerWidth - safe[2], innerHeight - safe[3])),
        };
      });
      report.cases.push({ size, ...info });
      assert.ok(info.hit && !info.intersect && info.margin >= 12, size + ' tower/key overlap');
      assert.ok(info.left <= 0 && info.right >= 0, size + ' uncovered side of window');
    }
    await act('start:solo');
    await act('size:10');
    for (const size of ['1440x900', '390x844', '568x320', '844x390', '768x1024']) {
      const [width, height] = size.split('x').map(Number);
      await p.setViewportSize({ width, height });
      await snap(size + '-setup', 60);
    }
    report.errors = t.r.errors;
    report.external = t.r.external;
    save('hall', report);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.external, []);
    console.log('大厅窗口和按键', report.cases.length, '种尺寸通过');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
