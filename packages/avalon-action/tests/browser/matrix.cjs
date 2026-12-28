// Layout only: import fresh source from the built preview, use the actual bundled page's styles.
const { buildSync } = require('esbuild');
const { start, base, path, save, hash, url, sizes, groups, pause, assert, out } = require('./common.cjs');
const { readAtlas, metrics } = require('./measure.cjs');
const before = process.env.BASELINE === '1';
const standard = [
  '568x320',
  '640x320',
  '667x375',
  '740x360',
  '844x390',
  '512x340',
  '640x480',
  '390x844',
  '320x568',
  '1440x900',
];
const extended = [
  '1600x900',
  '1280x720',
  '1024x768',
  '912x720',
  '1366x768',
  '900x900',
  '375x667',
  '412x915',
  '768x1024',
  '540x720',
  '820x1180',
  '2560x1080',
  '1920x1080',
  '812x375',
  '896x414',
  '667x320',
  '932x430',
  '360x640',
  '384x832',
  '800x600',
];
const cases = process.argv.length > 2 ? process.argv.slice(2) : standard.concat(extended);
const bundle = buildSync({
  entryPoints: ['tests/layout.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  charset: 'utf8',
  absWorkingDir: base,
  write: false,
}).outputFiles[0].text;
const report = {
  hash,
  counts: { standard: 0, additional: 0, detailed: 0 },
  layout: {},
  typography: {},
  detailed: {},
  errors: [],
};
async function runValue(p, key) {
  const [width, height] = key.split('x').map(Number);
  await p.setViewportSize({ width, height });
  await pause(p);
  const rec = await p.evaluate(() => window.inspectTable(true));
  report.layout[key] = rec;
  report.counts[standard.includes(key) ? 'standard' : 'additional'] += rec.count;
  console.log(key, rec.rows.length + '/' + rec.count, JSON.stringify(rec.rows.slice(0, 1)).slice(0, 220));
  if (rec.rows.length && !before) process.exitCode = 1;
  if (!before) {
    // Check all five mission captions as well as the long six-character end label.
    // Use the rendered text rects, including the compact fourth-mission threshold.
    const typography = await p.evaluate(
      (groups) => {
        const bad = [];
        let rounds = 0,
          endings = 0,
          captionGap = Infinity;
        for (const id of groups) {
          const [head, variant] = id.split('-'),
            n = +head;
          const record = (round, reason) => bad.push({ id, round, reason });
          for (let round = 0; round < 5; round++) {
            window.oneTable(n, 0, 'team', 'solo', variant, round);
            rounds++;
            const stops = Array.from(document.querySelectorAll('.milestone'));
            const caption = (s) => s.querySelector('.counter-label');
            if (stops.length !== 5 || !stops[round].classList.contains('current'))
              record(round + 1, 'current');
            if (stops.filter((e) => e.classList.contains('done')).length !== round) record(round + 1, 'done');
            // All seven editions use two failure cards for the fourth mission.
            if (round <= 3 && !caption(stops[3]).innerText.includes('×2')) record(round + 1, 'threshold');
            if (stops.some((stop, i) => i !== 3 && caption(stop).innerText.includes('×2')))
              record(round + 1, 'unexpected threshold');
            if (stops.some((el) => !el.getAttribute('aria-label').includes('张失败票')))
              record(round + 1, 'accessible names');
            let right;
            for (const label of stops.map(caption).filter((e) => e.innerText)) {
              const r = document.createRange();
              r.selectNodeContents(label);
              const box = r.getBoundingClientRect();
              if (right !== undefined) {
                const space = box.left - right;
                captionGap = Math.min(captionGap, space);
                if (space < 1.5) record(round + 1, 'label gap ' + space.toFixed(2));
              }
              right = box.right;
            }
            for (const e of document.querySelectorAll('.move-text,.press-key,.attendees,.move-title')) {
              if (e.scrollWidth > e.clientWidth + 2) record(round + 1, 'overflow ' + e.className);
            }
          }
          window.oneTable(n, 0, 'over', 'shared', variant);
          endings++;
          for (const role of document.querySelectorAll('.c-job')) {
            const box = role.getBoundingClientRect(),
              seat = role.parentElement;
            const below = seat.querySelector('.c-plaque').getBoundingClientRect();
            if (
              !role.textContent.includes('未检测感染者') ||
              role.scrollWidth > role.clientWidth + 1 ||
              below.top - box.bottom < 2
            )
              record(6, 'role');
            if (getComputedStyle(seat.querySelector('.piece-fallback')).visibility !== 'hidden')
              record(6, 'underlay');
          }
        }
        return { rounds, endings, minCaptionGap: Math.round(captionGap * 100) / 100, bad };
      },
      ['5', '6', '7', '8', ...groups]
    );
    report.typography[key] = typography;
    if (typography.bad.length) {
      console.log('  captions', key, typography.bad.length, typography.bad.slice(0, 2));
      if (!before) process.exitCode = 1;
    }
  }
  if (!sizes.includes(key)) return;
  const detailed = await p.evaluate((groups) => {
    const bad = [],
      min = {};
    let count = 0;
    for (const group of groups) {
      const [n, variant] = group.split('-');
      for (let i = 0; i < Number(n); i++) {
        for (const phase of ['team', 'vote', 'mission']) {
          const defects = window.oneTable(Number(n), i, phase, 'shared', variant);
          const { min: values, issues } = window.readMetrics();
          count++;
          if (values.gearTop.value < 3.9 || values.gearRight.value < 11.9 || values.gearHeight.value < 31.9)
            defects.push('settings');
          if (values.pawnToPlaque.value < 1.5 || values.knightToPlaque.value < 1.5)
            defects.push('fallback art');
          if (values.betweenSeats.value < 1) defects.push('seat spacing');
          if (defects.length || issues.length) bad.push({ group, leader: i + 1, phase, issues, defects });
          for (const [k, v] of Object.entries(values)) {
            if (!min[k] || min[k].value > v.value) min[k] = { group, leader: i + 1, phase, ...v };
          }
        }
      }
    }
    return { count, min, bad };
  }, groups);
  report.detailed[key] = detailed;
  report.counts.detailed += detailed.count;
  console.log(
    '  detailed',
    detailed.bad.length,
    '/' + detailed.count,
    Object.entries(detailed.min)
      .map(([k, v]) => k + '=' + v.value)
      .join(' ')
  );
  if (!before && detailed.bad.length) process.exitCode = 1;
  for (const [n, i] of [
    [9, 0],
    [9, 4],
    [10, 1],
    [10, 3],
    [10, 4],
    [10, 5],
    [10, 7],
  ]) {
    await p.evaluate(([n, i]) => window.oneTable(n, i, 'vote', 'shared', 'hidden'), [n, i]);
    await p.screenshot({ path: path.join(out, 'locked-' + key + '-' + n + '-' + (i + 1) + '.png') });
  }
}
(async () => {
  const b = await start();
  try {
    report.browser = b.version();
    const p = await b.newPage({ offline: true, reducedMotion: 'reduce' });
    p.on('pageerror', (err) => report.errors.push(err.message.slice(0, 180)));
    await p.goto(url);
    await p.evaluate(() => document.fonts.ready);
    report.atlas = await p.evaluate(readAtlas);
    await p.evaluate(bundle + '\nwindow.readMetrics=' + metrics.toString() + ';');
    await p.evaluate(() => {
      window.oneTable(10, 0, 'vote');
      return document.fonts.ready;
    });
    for (const key of cases) await runValue(p, key);
    const session = await p.context().newCDPSession(p);
    report.insets = {};
    for (const size of sizes) {
      const [width, height] = size.split('x').map(Number);
      await p.setViewportSize({ width, height });
      const insets = { left: 44, right: 44, bottom: 21, top: 0 };
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await pause(p);
      const rows = await p.evaluate((groups) => {
        const defects = [];
        let count = 0;
        for (const id of groups) {
          const [n, variant] = id.split('-');
          for (const mode of ['shared', 'solo']) {
            for (let i = 0; i < Number(n); i++) {
              for (const phase of ['team', 'vote', 'mission']) {
                count++;
                const issues = window.oneTable(Number(n), i, phase, mode, variant);
                const { min } = window.readMetrics();
                if (min.gearRight.value < 52 || min.gearTop.value < 3.9) issues.push('unsafe gear');
                if (min['c-votedEdge']?.value < 46) issues.push('lock in safe area');
                if (min.controls.value < 1 && min.controls.who.at(-1) === 'av-btn') issues.push('rail tight');
                if (min.controls.value < 0) issues.push('controls ' + JSON.stringify(min.controls));
                if (issues.length) defects.push({ id, mode, phase, i, issues });
              }
            }
          }
        }
        return { count, defects };
      }, groups);
      report.insets[size] = { insets, ...rows };
      console.log('insets', size, rows.defects.length + '/' + rows.count, rows.defects.slice(0, 1));
      if (rows.defects.length && !before) process.exitCode = 1;
      await p.screenshot({ path: path.join(out, 'insets-' + size + '.png') });
    }
    assert.deepEqual(report.errors, []);
    console.log(report.counts, report.atlas);
  } finally {
    save('matrix', report);
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
