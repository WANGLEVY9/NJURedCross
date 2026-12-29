/* global loadSiteAudio */ // Injected by esbuild only for the website bundle.
// The local, interactive page owns a single audio graph. The public window
// displays a projection only. Nothing here reads a hand, seat, vote or role.
const quietActions = new Set([
  'seat',
  'clear',
  'prepare',
  'begin',
  'again',
  'receive',
  'reveal',
  'nextCard',
  'myRole',
  'cover',
  'ballot',
  'pickVote',
  'castVote',
  'pickPerson',
  'mark',
  'unlock',
  'mute',
  'option',
  'send',
  'proceed',
  'makeAccusation',
  'resolve',
  'botAccuse',
  'dawn',
  'fastForward',
  'autoTeam',
]);
const outcomes = new Set(['success', 'failure', 'guard', 'threat', 'day']);
const weights = {
  tap: 0.74,
  tap2: 0.74,
  pick: 0.6,
  pick2: 0.6,
  unpick: 0.78,
  clear: 0.79,
  deal: 0.79,
  open: 0.76,
  cover: 0.69,
  seal: 0.75,
  start: 0.69,
  reject: 0.72,
  day: 0.56,
  success: 0.52,
  failure: 0.55,
  guard: 0.69,
  threat: 0.66,
};
const limit = (x) => Math.min(1, Math.max(0, x / 100));

function bytes(data) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data).buffer;
  const bin = atob(data),
    arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr.buffer;
}

export function soundscape(settings, library = globalThis.AVALON_SOUND) {
  let ctx, main, bed, duck, props, compressor;
  let scene = 'hall',
    blocked = false,
    disposed = false,
    sleepTimer;
  let active = null,
    retiring = null,
    decoded = null,
    bank = null,
    waiting = null;
  let duckUntil = 0;
  const serial = { tap: 0, pick: 0 };
  const pending = new Map(),
    voices = new Set(),
    failed = new Set();
  const downloads = library?.urls ? new AbortController() : null;
  const offsets = { hall: 0, table: 0 };
  const recent = new Map();
  const canPlay = () => !disposed && !blocked && !document.hidden && !settings.mute && settings.volume > 0;
  const playBed = () => canPlay() && settings.music && settings.musicLevel > 0;
  const playProps = () => canPlay() && settings.effects && settings.effectsLevel > 0;
  const level = (bus, value, seconds = 0.022) => {
    const p = bus.gain,
      now = ctx.currentTime;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(value, now, seconds);
  };
  function gain(to, initial = 0) {
    const g = ctx.createGain();
    g.gain.value = initial;
    g.connect(to);
    return g;
  }
  function stop(item, fade = 0) {
    if (!item) return;
    try {
      if (fade) level(item.amp, 0, fade / 5);
      else item.amp.gain.cancelScheduledValues(ctx.currentTime).setValueAtTime(0, ctx.currentTime);
      item.src.stop(ctx.currentTime + fade);
    } catch {
      /* Natural end and a scene change can share a frame. */
    }
  }
  function free(item) {
    item.src.disconnect();
    item.amp.disconnect();
    item.src.onended = null;
    voices.delete(item);
    if (retiring === item) retiring = null;
  }
  function stopVoices(fade = 0.018) {
    waiting = null;
    for (const item of voices) stop(item, fade);
    recent.clear();
    voices.clear();
    duckUntil = 0;
    level(duck, 1);
  }
  function stopBed(seconds, remember) {
    if (retiring) stop(retiring);
    retiring = null;
    if (!active) return;
    if (remember) {
      const elapsed = Math.max(0, ctx.currentTime - active.start);
      offsets[active.key] = (active.offset + elapsed) % active.src.loopEnd;
    }
    retiring = active;
    active = null;
    stop(retiring, seconds);
  }
  function startBed() {
    if (!playBed() || active || decoded?.key !== scene) return;
    const src = ctx.createBufferSource(),
      amp = gain(duck);
    src.buffer = decoded.buffer;
    src.loop = true;
    src.loopEnd = Math.min(src.buffer.duration, library.info[scene].seconds);
    const offset = offsets[scene] % src.loopEnd;
    const item = { src, amp, key: scene, start: ctx.currentTime, offset };
    src.connect(amp);
    src.onended = () => free(item);
    active = item;
    src.start(ctx.currentTime, offset);
    level(amp, scene === 'hall' ? 0.86 : 0.54, retiring ? 0.16 : 0.085);
  }
  function load(key) {
    if (pending.has(key) || failed.has(key)) return;
    // Decoding may finish after changing scenes, muting or leaving the page.
    // No queued private actions are replayed when returning from the background.
    const job = Promise.resolve()
      .then(() => downloads ? loadSiteAudio(library.urls[key], downloads.signal) : bytes(library.files[key]))
      .then((data) => {
        if (!disposed) return ctx.decodeAudioData(data);
      })
      .then((buffer) => {
        if (disposed) return;
        if (key === 'tabletop') {
          bank = buffer;
          const hit = waiting;
          waiting = null;
          if (hit && performance.now() - hit.at < 220 && playProps()) sound(hit.key);
        } else if (key === scene && playBed()) {
          decoded = { key, buffer };
          startBed();
        }
      })
      .catch(() => {
        failed.add(key);
        if (key === 'tabletop') waiting = null;
      })
      .finally(() => pending.delete(key));
    pending.set(key, job);
  }
  function music() {
    if (!playBed()) {
      if (active) stopBed(0.09, true);
      return;
    }
    if (active?.key === scene) return;
    if (decoded?.key === scene) startBed();
    else load(scene);
  }
  function stage(page) {
    const next = page === 'play' ? 'table' : 'hall';
    if (scene === next) return;
    if (ctx) {
      stopBed(0.54, false);
      stopVoices();
      offsets[scene] = 0;
      // Keep only the current song in memory after the transition.
      decoded = null;
    }
    scene = next;
    if (ctx) music();
  }
  function silence() {
    clearTimeout(sleepTimer);
    stopVoices(0);
    stopBed(0, true);
    main.gain.cancelScheduledValues(ctx.currentTime).setValueAtTime(0, ctx.currentTime);
    if (ctx.state !== 'closed')
      void ctx
        .suspend()
        .then(() => {
          if (canPlay() && (playProps() || playBed()) && ctx.state === 'suspended') apply();
        })
        .catch(() => {});
  }
  function apply() {
    if (!ctx || disposed) return;
    clearTimeout(sleepTimer);
    if (blocked || document.hidden) {
      silence();
      return;
    }
    if (!canPlay() || (!playBed() && !playProps())) {
      level(main, 0, 0.006);
      stopVoices();
      stopBed(0.032, true);
      sleepTimer = setTimeout(() => {
        if (!disposed && !playBed() && !playProps()) silence();
      }, 52);
      return;
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
    level(main, limit(settings.volume), 0.014);
    level(bed, playBed() ? limit(settings.musicLevel) : 0, 0.035);
    level(props, playProps() ? limit(settings.effectsLevel) : 0, 0.012);
    if (!playProps()) stopVoices();
    else if (!bank) load('tabletop');
    music();
  }
  function unlock(e) {
    if (!library || !canPlay() || (!playProps() && !playBed())) return;
    if (e?.target?.closest?.('[data-do="mute"],[data-do="option:sound"]')) return;
    if (ctx) {
      if (ctx.state !== 'running') apply();
      return;
    }
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      ctx = new Audio({ latencyHint: 'interactive' });
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -7;
      compressor.knee.value = 7;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.004;
      compressor.release.value = 0.17;
      compressor.connect(ctx.destination);
      main = gain(compressor);
      bed = gain(main);
      props = gain(main);
      duck = gain(bed, 1);
      apply();
    } catch {
      if (ctx) void ctx.close().catch(() => {});
      ctx = null;
    }
  }
  function soften(seconds, depth) {
    const now = ctx.currentTime;
    if (duckUntil > now + seconds && depth > 0.37) return;
    duckUntil = now + seconds;
    level(duck, depth, 0.024);
    duck.gain.setTargetAtTime(1, duckUntil, 0.25);
  }
  function sound(key) {
    const now = ctx.currentTime,
      short = key === 'tap' || key === 'pick';
    const last = recent.get(key);
    if (last !== undefined && now - last < (short ? 0.055 : 0.085)) return;
    recent.set(key, now);
    if (short && serial[key]++ % 2) key += '2';
    const clip = library.info.tabletop.regions[key];
    if (!clip) return;
    const emphatic = outcomes.has(key);
    // End an earlier jingle gently if a player immediately advances to recap.
    if (emphatic || key === 'deal') {
      for (const item of voices) if (item.emphatic) stop(item, 0.078);
      if (key === 'deal') {
        duckUntil = 0;
        level(duck, 1);
      }
    }
    if (voices.size >= 5) {
      const first = voices.values().next().value;
      voices.delete(first);
      stop(first, 0.028);
    }
    const src = ctx.createBufferSource(),
      amp = gain(props, weights[key]);
    const rate = library.info.tabletop.rate;
    const item = { src, amp, emphatic };
    // Let a last ballot land before its public result sounds.
    const answer = emphatic || key === 'start' || key === 'reject';
    const when = answer ? Math.max(now + 0.004, (recent.get('seal') ?? -1) + 0.16) : now + 0.004;
    src.buffer = bank;
    src.connect(amp);
    src.onended = () => free(item);
    voices.add(item);
    if (emphatic) soften(Math.max(0.6, clip[1] / rate - 0.38), 0.37);
    else if (key === 'deal' || key === 'start' || key === 'reject') soften(0.42, 0.67);
    src.start(when, clip[0] / rate, clip[1] / rate);
  }
  function cue(key) {
    if (!ctx || !playProps() || failed.has('tabletop') || !Object.prototype.hasOwnProperty.call(weights, key))
      return;
    if (bank) sound(key);
    else {
      waiting = { key, at: performance.now() };
      load('tabletop');
    }
  }
  function action(key) {
    if (!quietActions.has(key)) cue('tap');
    else if (key === 'ballot') cue('open');
    else if (key === 'clear') cue('clear');
    else if (key === 'cover') cue('cover');
  }
  function page(away) {
    blocked = away;
    apply();
  }
  function dispose() {
    disposed = true;
    downloads?.abort();
    clearTimeout(sleepTimer);
    if (ctx) {
      silence();
      void ctx.close().catch(() => {});
    }
    pending.clear();
    decoded = bank = waiting = null;
  }
  return { unlock, apply, cue, action, stage, page, dispose };
}
