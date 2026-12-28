// Browser-only instruments. Monitor actual decoded sources and output without
// changing the user's mixer, opening a microphone or keeping private hands.
const { start, setup, hash, save, assert, base, fs, path, sizes, pause } = require('./common.cjs');
const { createHash } = require('node:crypto');
const report = { hash, clips: 0, settings: [], privateChecks: [], recovery: [], ranges: {}, stage: [] };
const library = path.join(base, 'audio'),
  info = JSON.parse(fs.readFileSync(path.join(library, 'clips.json')));
for (const name of ['hall', 'table', 'tabletop']) {
  const file = path.join(library, name + (name === 'tabletop' ? '.wav' : '.mp3'));
  assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'), info[name].sha256);
}
{
  const raw = fs.readFileSync(path.join(library, 'tabletop.wav'));
  const dur = (raw.length - 44) / 2;
  let end = 0;
  for (const [key, [i, n]] of Object.entries(info.tabletop.regions)) {
    assert.ok(i >= end && n > 0 && i + n <= dur, key);
    assert.equal(raw.readInt16LE(44 + 2 * i), 0, key + ' start');
    assert.equal(raw.readInt16LE(44 + 2 * (i + n - 1)), 0, key + ' end');
    let peak = 0;
    for (let j = i; j < i + n; j++) peak = Math.max(peak, Math.abs(raw.readInt16LE(44 + 2 * j)));
    assert.ok(peak > 6000 && peak < 24000, key + ' peak');
    end = i + n;
    report.clips++;
  }
  assert.equal(report.clips, 17);
}
function tapOutput() {
  if (self.probeAudio) return;
  const a = (self.probeAudio = {
    events: [],
    outputs: 0,
    loops: 0,
    live: 0,
    max: 0,
    peak: 0,
    ended: 0,
    problems: [],
    sources: new Set(),
  });
  const native = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...args) {
    if (dest === this.context.destination) {
      ++a.outputs;
      const c = (a.ctx = this.context),
        m = (a.meter = c.createAnalyser());
      m.fftSize = 8192;
      native.call(this, m);
      const data = new Float32Array(m.fftSize);
      a.read = () => {
        m.getFloatTimeDomainData(data);
        let pk = 0;
        for (const x of data) pk = Math.max(pk, Math.abs(x));
        if (!Number.isFinite(pk)) a.problems.push('nonfinite output');
        a.peak = Math.max(a.peak, pk);
        return pk;
      };
      setInterval(a.read, 45);
    }
    return native.call(this, dest, ...args);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const meta = globalThis.AVALON_SOUND.info,
      rate = meta.tabletop.rate,
      buffer = this.buffer;
    const key = this.loop
      ? buffer.duration < 60
        ? 'hall'
        : 'table'
      : Object.entries(meta.tabletop.regions).find(
          ([key, [i, n]]) => Math.abs(i - args[1] * rate) < 0.01 && Math.abs(n - args[2] * rate) < 0.01
        )?.[0];
    if (!key || this.playbackRate.value !== 1 || this.detune.value !== 0) a.problems.push('incorrect clip');
    if (this.loop) {
      ++a.loops;
      if (Math.abs(this.loopEnd - meta[key].seconds) > 0.03) a.problems.push('loop endpoint');
    } else a.max = Math.max(a.max, ++a.live);
    a.sources.add(this);
    a.events.push({
      key,
      when: args[0],
      offset: args[1],
      duration: args[2],
      started: this.context.currentTime,
    });
    this.addEventListener(
      'ended',
      () => {
        a.sources.delete(this);
        ++a.ended;
        if (this.loop) --a.loops;
        else --a.live;
      },
      { once: true }
    );
    return start.apply(this, args);
  };
}
const prefs = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('avalon-table-art-proof-08')));
const state = (p) =>
  p.evaluate(() => {
    const a = globalThis.probeAudio;
    return {
      state: a.ctx?.state || 'cold',
      outputs: a.outputs,
      loops: a.loops,
      live: a.live,
      max: a.max,
      peak: a.peak,
      level: a.read?.() || 0,
      keys: a.events.map((e) => e.key),
      problems: a.problems,
    };
  });
const waitKey = (p, k) =>
  p.waitForFunction((k) => globalThis.probeAudio.events.some((e) => e.key === k), k, { timeout: 6500 });
const waitIdle = (p) =>
  p.waitForFunction(
    () => globalThis.probeAudio.ctx?.state === 'suspended' && !globalThis.probeAudio.loops,
    null,
    { timeout: 4500 }
  );
const waitMusic = (p, n = 1) =>
  p.waitForFunction(
    (n) =>
      globalThis.probeAudio.ctx?.state === 'running' &&
      globalThis.probeAudio.loops === n &&
      globalThis.probeAudio.read() > 0.00005,
    n,
    { timeout: 6500 }
  );
const field = (p, k) => p.locator('input[data-field="' + k + '"]');
const select = async (p, k, v) => {
  const slider = field(p, k);
  await slider.fill(String(v));
  assert.equal(
    await slider.evaluate((el) => el.closest('.mix-level').querySelector('output').textContent),
    v + '%'
  );
  assert.equal((await prefs(p))[k], v);
};
async function layout(t) {
  const { p, act, snap, r } = t;
  await act('settings');
  await pause(p);
  const rec = await p.evaluate(() => {
    const sheet = document.querySelector('dialog[open] .sheet');
    const checks = [...sheet.querySelectorAll('button,input[type=range]')].map((e) => {
      const box = e.getBoundingClientRect();
      const target = document.elementFromPoint(box.left + box.width * 0.5, box.top + box.height * 0.5);
      return !!target && e.contains(target);
    });
    const rows = [...sheet.querySelectorAll('.mix-level')].map((e) => {
      const f = e.querySelector('input');
      return [f.clientWidth, e.querySelector('button').clientHeight, e.scrollWidth - e.clientWidth];
    });
    return {
      height: sheet.clientHeight,
      overflow: sheet.scrollHeight - sheet.clientHeight,
      rows,
      reachable: checks.every(Boolean),
    };
  });
  assert.equal(rec.overflow, 0, r.size + ' settings scroll');
  assert.ok(
    rec.reachable &&
      rec.rows.length === 3 &&
      rec.rows.every(([w, h, spill]) => w >= 68 && h >= 38 && spill <= 1),
    JSON.stringify(rec)
  );
  report.settings.push({ size: r.size, screen: r.mode || 'home', touch: r.touch, ...rec });
  await snap('mix-' + (r.mode || 'home') + '-' + r.size);
}
async function finish(t) {
  const s = await state(t.p);
  assert.deepEqual(s.problems, []);
  assert.ok(s.outputs <= 1);
  assert.ok(s.peak < 0.95);
  assert.deepEqual(t.r.errors, []);
  assert.deepEqual(t.r.external, []);
  await t.ctx.close();
}
async function levels(b) {
  const t = await setup(b, { size: '568x320', mute: true }),
    { p, act } = t;
  await p.evaluate(tapOutput);
  await layout(t);
  assert.equal((await state(p)).state, 'cold', 'respect stored mute before first touch');
  assert.equal(await field(p, 'volume').inputValue(), '45');
  assert.equal(await field(p, 'musicLevel').inputValue(), '60');
  assert.equal(await field(p, 'effectsLevel').inputValue(), '80');
  await act('option:sound');
  await waitMusic(p);
  await act('option:music');
  await p.waitForFunction(() => !globalThis.probeAudio.loops);
  await p.waitForTimeout(300);
  assert.ok((await state(p)).level < 0.00005);
  await select(p, 'effectsLevel', 48);
  await waitKey(p, 'tap');
  await p.waitForFunction(() => globalThis.probeAudio.read() > 0.0004);
  const fx = await state(p);
  assert.ok(fx.keys.includes('tap') && !fx.loops, 'effects only');
  await act('option:effects');
  await waitIdle(p);
  await act('option:music');
  await waitMusic(p);
  const musicOnly = await state(p);
  await select(p, 'effectsLevel', 67);
  await act('quality:low');
  const still = await state(p);
  assert.deepEqual(still.keys, musicOnly.keys, 'no effects while off');
  await select(p, 'musicLevel', 0);
  await waitIdle(p);
  await select(p, 'musicLevel', 36);
  await waitMusic(p);
  await act('option:effects');
  await select(p, 'effectsLevel', 0);
  await p.waitForTimeout(350);
  const zero = await state(p);
  await act('quality:auto');
  assert.deepEqual((await state(p)).keys, zero.keys, 'zero effects level');
  await select(p, 'volume', 0);
  await waitIdle(p);
  await select(p, 'volume', 54);
  await waitMusic(p);
  await select(p, 'effectsLevel', 72);
  const bounds = await field(p, 'musicLevel').boundingBox();
  await p.touchscreen.tap(bounds.x + bounds.width * 0.68, bounds.y + bounds.height / 2);
  const m = (await prefs(p)).musicLevel;
  assert.ok(m >= 58 && m <= 80, 'native range touch input');
  await field(p, 'musicLevel').press('ArrowLeft');
  assert.equal((await prefs(p)).musicLevel, m - 1, 'keyboard change');
  const n = (await state(p)).keys.length;
  await act('option:sound');
  await waitIdle(p);
  await act('close');
  await act('settings');
  assert.equal((await state(p)).keys.length, n);
  const saved = await prefs(p);
  await p.reload();
  await p.evaluate(tapOutput);
  await act('settings');
  assert.equal((await state(p)).state, 'cold');
  assert.deepEqual(await prefs(p), saved);
  for (const k of ['volume', 'musicLevel', 'effectsLevel'])
    assert.equal(await field(p, k).inputValue(), String(saved[k]));
  await act('option:sound');
  await waitMusic(p);
  await act('close');
  await p.waitForTimeout(650);
  const bg = await state(p);
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await p.waitForFunction(() => globalThis.probeAudio.ctx.state === 'suspended');
  await p.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await waitMusic(p);
  await p.waitForTimeout(400);
  let q = await state(p);
  assert.equal(q.outputs, 1);
  assert.equal(q.loops, 1);
  assert.deepEqual(q.keys.slice(bg.keys.length), ['hall']);
  const resumed = await p.evaluate(() => globalThis.probeAudio.events.at(-1).offset);
  assert.ok(resumed > 0.35);
  const mark = q.keys.length;
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.waitForFunction(() => globalThis.probeAudio.ctx.state === 'suspended');
  await p.waitForTimeout(120);
  await p.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await waitMusic(p);
  await p.waitForTimeout(250);
  q = await state(p);
  assert.deepEqual(q.keys.slice(mark), ['hall']);
  report.ranges = {
    masterZero: true,
    musicOnly: true,
    effectsOnly: true,
    savedMute: true,
    restoredSliders: true,
    rangeTouch: true,
    keyboard: true,
    simulatedPageAndVisibility: true,
    resumedOffset: resumed,
    peak: q.peak,
  };
  await finish(t);
}
async function screens(b) {
  for (const size of ['320x568', '390x844', ...sizes, '1440x900']) {
    const t = await setup(b, { size, mute: false }),
      { p, act } = t;
    await p.evaluate(tapOutput);
    assert.equal((await state(p)).state, 'cold');
    if (size !== '568x320') {
      await layout(t);
      await waitMusic(p);
      await act('close');
    }
    await t.choose('10', 'shared');
    await waitMusic(p);
    await t.begin();
    await waitKey(p, 'table');
    await waitKey(p, 'deal');
    await layout(t);
    await p.waitForFunction(
      () =>
        globalThis.probeAudio.loops === 1 &&
        [...globalThis.probeAudio.sources].some((s) => s.loop && s.buffer.duration > 90)
    );
    await p.waitForTimeout(250);
    const k = await state(p);
    for (const key of ['hall', 'table', 'deal'])
      assert.equal(k.keys.filter((s) => s === key).length, 1, key + ' played once');
    assert.ok(k.peak > 0.001 && k.outputs === 1);
    report.stage.push({ size, context: k.outputs, peak: k.peak, loop: k.loops, maxVoices: k.max });
    await t.finish();
    await finish(t);
  }
}
// Run pass-and-play in both directions. No vote, seat, role, name or hint
// text is stored in this proof. Match the actual offset and duration of seals.
async function privateFlow(b, win) {
  const t = await setup(b, {
      size: win ? '667x375' : '568x320',
      seed: win ? 811 : 812,
      mute: false,
      quality: 'low',
    }),
    { p, act, ctx } = t;
  await p.evaluate(tapOutput);
  await t.choose('5', 'shared');
  await waitMusic(p);
  await t.begin();
  await waitKey(p, 'table');
  const popup = p.waitForEvent('popup');
  await act('project');
  const cast = await popup;
  await cast.locator('.council.cast').waitFor();
  await p.bringToFront();
  const record = { teamVotes: 0, missionVotes: 0, edits: 0, identicalSeals: false, castSilent: false };
  const delta = async (a, want) => {
    const count = (await state(p)).keys.length;
    await act(a);
    const keys = (await state(p)).keys.slice(count);
    assert.deepEqual(keys, want, 'sound for ' + a.split(':')[0]);
  };
  const guards = [],
    threats = [];
  let expert;
  for (let k = 0; k < 5; k++) {
    await p.waitForTimeout(95);
    await delta('receive', ['open']);
    if ((await p.locator('.your-card h2').innerText()) === '疾控专家') expert = k;
    ((await p.locator('.your-card .threat').count()) ? threats : guards).push(k);
    await delta('nextCard', ['cover']);
  }
  for (let i = 0; i < 4; i++) await act('dawn');
  await waitKey(p, 'day');
  assert.equal(await t.phase(), 'team');
  assert.ok(expert !== undefined && threats.length === 2);
  const castOne = async (yes, canChange, expected) => {
    await p.waitForTimeout(95);
    await delta('ballot', ['open']);
    if (canChange) {
      await delta('pickVote:' + (yes ? 'no' : 'yes'), []);
      record.edits++;
    }
    await delta('pickVote:' + (yes ? 'yes' : 'no'), []);
    await delta('castVote', expected ? ['seal', expected] : ['seal']);
    if (expected) {
      const [a, c] = await p.evaluate(() => globalThis.probeAudio.events.slice(-2));
      assert.ok(c.when - a.when > 0.149, 'seal before result');
    }
  };
  for (let round = -1; round < 3; round++) {
    const n = Number(await p.locator('.move-title b').innerText());
    const team = [threats[0], ...guards].slice(0, n);
    if (round === -1) {
      await act('seat:0');
      await act('seat:0');
      await act('seat:2');
      await act('clear');
      await waitKey(p, 'unpick');
      await waitKey(p, 'clear');
    }
    for (const s of team) await act('seat:' + s);
    await act('propose');
    assert.equal(await t.phase(), 'vote');
    for (let s = 0; s < 5; s++) {
      await castOne(round === -1 ? s < 2 : s >= 2, true, s !== 4 ? '' : round === -1 ? 'reject' : 'start');
      record.teamVotes++;
    }
    if (round === -1) {
      assert.equal(await t.panel(), 'event');
      await act('proceed');
      continue;
    }
    assert.equal(await t.phase(), 'mission');
    for (let i = 0; i < n; i++) {
      await castOne(win || i !== 0, i === 0, i === n - 1 ? (win ? 'success' : 'failure') : '');
      record.missionVotes++;
    }
    assert.equal(await t.panel(), 'event');
    await act('proceed');
  }
  if (win) {
    assert.equal(await t.phase(), 'assassination');
    await act('suspect');
    await delta('pickPerson:' + guards.find((x) => x !== expert), []);
    await delta('makeAccusation', ['guard']);
  }
  const ending = win ? 'guard' : 'threat';
  await waitKey(p, ending);
  assert.equal(await t.phase(), 'over');
  assert.equal(await t.panel(), 'recap');
  assert.equal(await p.locator('.final-banner.' + ending).count(), 1);
  const all = await p.evaluate(() =>
    globalThis.probeAudio.events.filter((e) => e.key === 'seal').map((e) => [e.offset, e.duration])
  );
  assert.equal(all.length, record.teamVotes + record.missionVotes);
  assert.equal(new Set(all.map((x) => x.join(':'))).size, 1);
  record.identicalSeals = true;
  record.castSilent = await cast.evaluate(
    () => !globalThis.AVALON_SOUND && !document.querySelector('audio,video,script')
  );
  assert.ok(record.castSilent);
  await act('exit');
  await act('leave');
  await p.waitForFunction(
    () =>
      globalThis.probeAudio.loops === 1 &&
      [...globalThis.probeAudio.sources].some((s) => s.loop && s.buffer.duration < 60)
  );
  const result = await state(p);
  assert.equal(result.keys.filter((key) => key === 'table').length, 1);
  assert.equal(result.keys.filter((key) => key === 'hall').length, 2);
  assert.equal(result.keys.filter((key) => key === ending).length, 1);
  Object.assign(record, {
    ending,
    returned: true,
    peak: result.peak,
    maxConcurrentEffects: result.max,
    unique: [...new Set(result.keys)].sort(),
  });
  report.privateChecks.push(record);
  await t.finish();
  await finish(t);
}
async function resilience(b) {
  for (const type of ['noAudio', 'decodeError', 'stale', 'rapid']) {
    const t = await setup(b, { size: '844x390', mute: false, fallback: true });
    const { p, act } = t;
    await p.evaluate(tapOutput);
    await p.evaluate((type) => {
      if (type === 'noAudio') {
        self.AudioContext = self.webkitAudioContext = undefined;
        return;
      }
      const decode = AudioContext.prototype.decodeAudioData;
      if (type === 'decodeError')
        AudioContext.prototype.decodeAudioData = () =>
          Promise.reject(new Error('browser format unavailable'));
      else if (type === 'stale')
        AudioContext.prototype.decodeAudioData = async function (...args) {
          const buffer = await decode.apply(this, args);
          if (buffer.duration < 65) await new Promise((r) => setTimeout(r, 1100));
          return buffer;
        };
    }, type);
    if (type === 'rapid') {
      await act('settings');
      await waitMusic(p);
      await p.evaluate(() => {
        const btn = () => document.querySelector('dialog [data-do="option:music"]');
        for (let i = 0; i < 20; i++) btn().click();
        const mixer = document.querySelector('input[data-field=effectsLevel]');
        for (let i = 0; i < 50; i++) mixer.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await p.waitForTimeout(700);
      const s = await state(p);
      assert.equal(s.loops, 1);
      assert.equal(s.live, 0);
      assert.ok(s.keys.filter((x) => x.startsWith('tap')).length <= 4, 'burst limited');
      await act('close');
    }
    await t.choose('10');
    await t.begin();
    await act('seat:0');
    await act('clear');
    if (type === 'stale') {
      await waitKey(p, 'table');
      await p.waitForTimeout(1450);
      const audio = await state(p);
      assert.deepEqual(
        audio.keys,
        ['table'],
        'a late decode must not play the previous song or a queued action'
      );
    }
    if (type === 'noAudio' || type === 'decodeError') assert.deepEqual((await state(p)).keys, []);
    if (type === 'noAudio') assert.equal((await state(p)).outputs, 0);
    assert.equal(await t.phase(), 'team');
    report.recovery.push(type);
    await t.finish();
    await finish(t);
  }
}
// Run explicitly with --loops to check both music seams at playback speed.
async function loopCheck(b) {
  const testSong = async (which) => {
    const t = await setup(b, { size: '844x390', touch: true, mute: false, fallback: true }),
      { p, act } = t;
    await p.evaluate(tapOutput);
    if (which === 'hall') {
      await act('settings');
    } else {
      await t.choose('10');
      await t.begin();
    }
    await waitKey(p, which);
    const result = await p.evaluate(async (key) => {
      const a = globalThis.probeAudio,
        source = [...a.sources].find((s) => s.loop && s.buffer.duration < 60 === (key === 'hall'));
      const buf = source.buffer;
      if (source.playbackRate.value !== 1) throw Error('speed');
      const began = a.events.find((e) => e.key === key).when;
      const len = source.loopEnd;
      const endFrame = Math.round(len * buf.sampleRate);
      const jump = [];
      for (let channel = 0; channel < buf.numberOfChannels; channel++) {
        const x = buf.getChannelData(channel);
        jump.push(+Math.abs(x[endFrame - 1] - x[0]).toFixed(8));
      }
      const limit = performance.now() + (len + 20) * 1000;
      while (a.ctx.currentTime - began < len + 0.82) {
        if (performance.now() > limit) throw Error('audio clock stopped before loop');
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      return {
        song: key,
        speed: source.playbackRate.value,
        duration: len,
        elapsed: +(a.ctx.currentTime - began).toFixed(3),
        sourceCount: a.events.filter((v) => v.key === key).length,
        nativeSampleRate: buf.sampleRate,
        channels: buf.numberOfChannels,
        decodedLength: buf.duration,
        boundaryJump: jump,
        resumedPeak: +a.read().toFixed(6),
        active: a.sources.has(source) && a.loops === 1,
        stillPlaying: a.ctx.state === 'running',
        issues: a.problems,
      };
    }, which);
    console.log(result);
    assert.ok(
      result.elapsed > result.duration &&
        result.active &&
        result.stillPlaying &&
        result.sourceCount === 1 &&
        result.channels === 2 &&
        result.resumedPeak > 0.0003
    );
    assert.ok(result.boundaryJump.every((x) => x < 0.008));
    assert.deepEqual(result.issues, []);
    await t.finish();
    await t.ctx.close();
    return result;
  };
  const songs = await Promise.all(['hall', 'table'].map(testSong));
  save('loopcheck', { hash, songs, passed: true });
}
(async () => {
  const b = await start();
  try {
    if (process.argv.includes('--loops')) {
      await loopCheck(b);
      return;
    }
    await levels(b);
    await screens(b);
    for (const win of [true, false]) await privateFlow(b, win);
    await resilience(b);
    const cues = new Set(report.privateChecks.flatMap((r) => r.unique));
    assert.ok(
      Object.keys(info.tabletop.regions).every((key) => cues.has(key)),
      JSON.stringify([...cues])
    );
    report.passed = true;
    save('audio', report);
    console.log(
      '声音通过',
      report.clips,
      '种音效',
      report.settings.length,
      '种设置画面，2 局传递投票与结局，4 项异常与快速操作'
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e.stack);
  process.exitCode = 1;
});
