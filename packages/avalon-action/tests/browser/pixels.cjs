// Check projected silhouettes at rest on real WebGL. Pixel reads are for QA only (never used for performance).
const { start, setup, hash, sizes, groups, assert, save, pause } = require('./common.cjs');
const { metrics, readAtlas } = require('./measure.cjs');
const before = process.env.BASELINE === '1';
const report = { hash, cases: [] };
function instrument() {
  const draw = WebGL2RenderingContext.prototype.drawElements;
  let last = null;
  const buffers = [null, null];
  WebGL2RenderingContext.prototype.drawElements = function (mode, count, ...rest) {
    if (!this.canvas.parentElement?.classList.contains('model-slot'))
      return draw.call(this, mode, count, ...rest);
    const w = this.drawingBufferWidth,
      h = this.drawingBufferHeight;
    const capture = () => {
      const index = last === buffers[0] ? 1 : 0;
      if (buffers[index]?.length !== 4 * w * h) buffers[index] = new Uint8Array(4 * w * h);
      const a = buffers[index];
      this.readPixels(0, 0, w, h, this.RGBA, this.UNSIGNED_BYTE, a);
      return a;
    };
    if (count === 7204 * 3) {
      window.pixels = [];
      last = null;
      if (window.traces) window.traces.push(window.pixels);
      return draw.call(this, mode, count, ...rest);
    }
    // Motion needs only the moving piece's before/after framebuffers. Reading
    // ten whole boards back per frame can stall the GPU beyond the entire lift.
    // All other pieces are still drawn in order. The static suite checks every
    // silhouette and the motion suite compares this one to every seat label.
    if (Number.isInteger(window.traceSeat) && (!window.traces || window.pixels.length !== window.traceSeat)) {
      window.pixels.push(null);
      return draw.call(this, mode, count, ...rest);
    }
    if (!last) last = capture();
    const result = draw.call(this, mode, count, ...rest);
    const next = capture();
    let l = w,
      t = h,
      r = 0,
      b = 0;
    for (let i = 0; i < next.length; i += 4) {
      if (
        Math.max(
          Math.abs(last[i] - next[i]),
          Math.abs(last[i + 1] - next[i + 1]),
          Math.abs(last[i + 2] - next[i + 2])
        ) < 16
      )
        continue;
      const x = (i >> 2) % w,
        y = h - 1 - Math.floor((i >> 2) / w);
      l = Math.min(l, x);
      r = Math.max(r, x + 1);
      t = Math.min(t, y);
      b = Math.max(b, y + 1);
    }
    last = next;
    const box = this.canvas.getBoundingClientRect();
    window.pixels.push([
      (l * box.width) / w,
      (t * box.height) / h,
      (r * box.width) / w,
      (b * box.height) / h,
    ]);
    return result;
  };
}
async function test(b, size, group) {
  const t = await setup(b, { size });
  const { p, act, r } = t;
  const id = group + '-' + size;
  report.cases.push(r);
  try {
    await p.evaluate(instrument);
    await p.evaluate(readAtlas);
    await t.choose(group, 'shared');
    await act('begin');
    await t.ready();
    const n = parseInt(group);
    for (let i = 0; i < n; i++) {
      await act('receive');
      await act('nextCard');
    }
    await act('skip');
    await act('fastForward');
    r.min = {};
    r.issues = [];
    for (let i = 0; i < n; i++) {
      if (i) {
        await act('chooseLeader');
        await act('pickPerson:' + i);
        await act('appoint');
      }
      await act('seat:' + i);
      await act('seat:' + ((i + 1) % n));
      await act('seat:' + ((i + 2) % n));
      await pause(p);
      const pixels = await p.evaluate(() => window.pixels);
      const { rows } = await p.evaluate(metrics, true);
      assert.equal(pixels.length, n);
      const keep = (k, v, who) => {
        if (r.min[k] === undefined || r.min[k] > v) r.min[k] = Math.round(v * 100) / 100;
        if (v < 0) r.issues.push([i + 1, who, k, Math.round(v * 100) / 100]);
      };
      const dist = (a, b) => Math.max(b[0] - a[2], a[0] - b[2], b[1] - a[3], a[1] - b[3]);
      for (let j = 0; j < n; j++) {
        const sprite = pixels[j],
          parts = rows[j].parts;
        assert.ok(sprite[2] > sprite[0] && sprite[3] > sprite[1]);
        keep(j === i ? 'knight' : 'pawn', parts.plaque[1] - sprite[3], j + 1);
        for (const k of ['leader-note', 'c-joined']) if (parts[k]) keep(k, dist(parts[k], sprite), j + 1);
        for (let s = 0; s < n; s++)
          if (s !== j) {
            for (const [k, part] of Object.entries(rows[s].parts)) {
              keep('other', dist(sprite, k === 'piece' ? pixels[s] : part), [j + 1, s + 1, k]);
            }
          }
      }
      if ([1, 4, 5].includes(i)) await t.snap('webgl-' + id + '-' + (i + 1));
      await act('clear');
    }
    console.log(id, r.min, r.issues.length, JSON.stringify(r.issues.slice(0, 3)));
    if (!before) {
      assert.ok(!r.issues.length, 'pixel overlaps');
      assert.ok(
        r.min.other >= 1 && r.min.pawn >= 1 && r.min.knight >= 1,
        'at least one CSS px between meshes and labels'
      );
    }
    await t.finish();
  } catch (e) {
    r.failure = e.message.slice(0, 320);
    console.error(id, r.failure);
    process.exitCode = 1;
  } finally {
    await t.ctx.close();
    save('pixels', report);
  }
}
module.exports = { instrument };
if (require.main === module)
  (async () => {
    const b = await start();
    try {
      report.browser = b.version();
      for (const size of process.env.PIXEL_SIZES?.split(',') || sizes) {
        for (const group of process.argv.length > 2 ? process.argv.slice(2) : groups)
          await test(b, size, group);
      }
    } finally {
      await b.close();
    }
  })().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
