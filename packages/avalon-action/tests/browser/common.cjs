// The review page is tested offline. Only the browser test context fixes the deal.
const { chromium } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const base = path.resolve(__dirname, '../..');
const file = path.resolve(process.env.TABLEFILE || path.join(base, 'play.html'));
const url = pathToFileURL(file).href;
const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const out = path.resolve(process.env.PROOF_DIR || path.join(base, '.proof'));
fs.mkdirSync(out, { recursive: true });
const save = (name, data) =>
  fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(data, null, 2) + '\n');
const start = (args = []) =>
  chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined, headless: true, args });
const sizes = ['568x320', '667x375', '844x390'];
const groups = ['9-rumor', '9-hidden', '10'];
const selector = (action) => '[data-do="' + action + '"]';
const pause = async (p) =>
  p.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
  );
const truth = (ok, message) => assert.ok(ok, message);
async function setup(browser, options) {
  const {
    size = '568x320',
    quality = 'auto',
    fallback = false,
    motion = false,
    leader = 0,
    seed = 8408,
    scale = 1,
    mute = true,
  } = options;
  const [width, height] = size.split('x').map(Number);
  const touch = options.touch ?? (width <= 540 || height <= 500);
  const ctx = await browser.newContext({
    offline: true,
    viewport: { width, height },
    deviceScaleFactor: scale,
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: motion ? 'no-preference' : 'reduce',
    acceptDownloads: false,
    locale: 'zh-CN',
  });
  const r = { size, touch, quality, motion, fallback, errors: [], warnings: [], external: [], actions: 0 };
  ctx.on('request', (req) => {
    if (req.url() !== url && !/^(data:|blob:|about:)/.test(req.url()))
      r.external.push(req.url().slice(0, 120));
  });
  ctx.on('page', (pg) => {
    pg.on('pageerror', (e) => r.errors.push(e.message.slice(0, 220)));
    pg.on('console', (m) => {
      if (m.type() === 'error') r.errors.push(m.text().slice(0, 170));
      if (m.type() === 'warning') r.warnings.push(m.text().slice(0, 170));
    });
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(6500);
  await p.addInitScript(
    ({ quality, fallback, leader, seed, mute }) => {
      if (location.protocol !== 'file:') return;
      const pref = 'avalon-table-art-proof-08';
      if (!localStorage.getItem(pref)) localStorage.setItem(pref, JSON.stringify({ quality, mute }));
      if (seed !== null) {
        let s = seed,
          first = true;
        const rng = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
        Math.random = rng;
        const real = crypto.getRandomValues.bind(crypto);
        crypto.getRandomValues = (a) => {
          if (a.length !== 1 || !(a instanceof Uint32Array)) return real(a);
          a[0] = first && leader !== null ? leader : Math.floor(rng() * 4294967296);
          first = false;
          return a;
        };
      }
      const stats = (window.proof = {
        frames: 0,
        pieces: 0,
        knights: 0,
        renderer: null,
        contexts: 0,
        clicks: 0,
        board: [],
      });
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (t, ...rest) {
        if (/^webgl/.test(t) && fallback) return null;
        const gl = get.call(this, t, ...rest);
        if (t === 'webgl2' && gl && this.parentElement?.classList.contains('model-slot')) {
          window.proofContext = gl;
          const info = gl.getExtension('WEBGL_debug_renderer_info');
          stats.renderer = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
          stats.contexts++;
          const draw = gl.drawElements.bind(gl);
          gl.drawElements = (mode, count, ...args) => {
            const tris = count / 3;
            if (tris === 7204) {
              stats.frames++;
              stats.board.push(performance.now());
            } else if (tris === 25125) stats.knights++;
            else stats.pieces++;
            return draw(mode, count, ...args);
          };
        }
        return gl;
      };
      document.addEventListener(
        'click',
        (ev) => {
          if (ev.isTrusted && ev.target.closest('[data-do]')) stats.clicks++;
        },
        true
      );
    },
    { quality, fallback, leader, seed, mute }
  );
  await p.goto(url);
  await p.evaluate(() => document.fonts.ready);
  const panel = () => p.evaluate(() => document.querySelector('dialog[open]')?.dataset.panel || '');
  const loc = async (a) =>
    p.locator(((await panel()) ? 'dialog[open] ' : '.av-stage ') + selector(a)).first();
  const phase = () =>
    p.locator('.council').evaluate((el) => [...el.classList].find((x) => x.startsWith('phase-')).slice(6));
  const seen = (a) =>
    p
      .locator('.av-stage ' + selector(a) + ':enabled')
      .count()
      .then(Boolean);
  const act = async (a, part = '') => {
    const node = await loc(a);
    if (!part) {
      if (touch) await node.tap();
      else await node.click();
    } else {
      const xy = await node.locator(part).boundingBox();
      assert.ok(xy, 'visible ' + part + ' for ' + a);
      const x = xy.x + xy.width * 0.5,
        y = xy.y + xy.height * 0.5;
      const hit = await p.evaluate(
        ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-do]')?.dataset.do,
        [x, y]
      );
      assert.equal(hit, a, 'hit ' + a + ' via ' + part);
      if (touch) await p.touchscreen.tap(x, y);
      else await p.mouse.click(x, y);
    }
    ++r.actions;
  };
  const snap = async (name, wait = 0) => {
    if (wait) await p.waitForTimeout(wait);
    await p.evaluate(() => document.fonts.ready);
    await pause(p);
    await p.screenshot({ path: path.join(out, name + '.png'), animations: 'allow' });
  };
  const ready = async () => {
    if (!fallback) await p.locator('.model-slot.ready').waitFor({ timeout: 14000 });
    else {
      await pause(p);
      assert.equal(await p.locator('.model-slot.ready').count(), 0);
      assert.equal(
        await p
          .locator('.piece-fallback')
          .first()
          .evaluate((e) => getComputedStyle(e).visibility),
        'visible'
      );
    }
  };
  const choose = async (id, mode = 'solo') => {
    const [n, variant] = id.split('-');
    await act('start:' + mode);
    if (n !== '8') await act('size:' + n);
    if (variant) {
      if (variant === 'hidden') await act('version:hidden');
      assert.equal(await (await loc('version:' + variant)).getAttribute('aria-pressed'), 'true');
    }
    r.group = id;
    r.mode = mode;
  };
  const begin = async () => {
    await act('begin');
    await ready();
    if (r.mode === 'solo') {
      assert.equal(await panel(), 'ready');
      await act('reveal');
      assert.equal(await panel(), 'identity');
      await act('cover');
    }
    assert.equal(await p.locator('.place').count(), parseInt(r.group));
  };
  const vote = async (yes) => {
    await act('ballot');
    assert.equal(await panel(), 'ballot');
    assert.ok(await (await loc('castVote')).isDisabled());
    const pick = 'pickVote:' + (yes ? 'yes' : 'no');
    await act(pick);
    assert.equal(await (await loc(pick)).getAttribute('aria-pressed'), 'true');
    await act('castVote');
    assert.notEqual(await panel(), 'ballot');
  };
  const finish = async () => {
    const { board, ...stats } = await p.evaluate(() => window.proof);
    r.render = stats;
    assert.equal(stats.clicks, r.actions, 'trusted click count');
    if (r.group && r.mode !== 'online') {
      if (fallback) assert.equal(stats.contexts, 0);
      else assert.ok(stats.frames && stats.knights && stats.pieces, 'WebGL table, knight and pawns');
    }
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.external, []);
    r.passed = true;
  };
  return { ctx, p, r, panel, loc, phase, seen, act, snap, ready, choose, begin, vote, finish };
}
module.exports = {
  fs,
  path,
  base,
  file,
  url,
  hash,
  out,
  save,
  start,
  sizes,
  groups,
  selector,
  pause,
  assert,
  truth,
  setup,
};
