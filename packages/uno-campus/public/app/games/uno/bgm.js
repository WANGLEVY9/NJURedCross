import { Ensemble } from './ensemble.js';
const STORE_KEY = 'nhrc-uno-bgm-volume';
const TRACK_STORE_KEY = 'nhrc-uno-bgm-track';
const LOOKAHEAD = 0.14;             // 提前调度窗口
const TICK_MS = 25;
// 根音与上方和声分开编排。旋律以 C4 为零点，每项为 [八分拍位置, 音高, 延音拍数]。
const lounge = [
  [-7, 0, 4, 9], [-5, 2, 5, 9], [-8, 0, 4, 7], [-3, 0, 4, 7],
  [-10, 0, 5, 9], [-5, 0, 5, 9], [-12, 4, 7, 11], [-12, 2, 4, 9],
];
export const BGM_TRACKS = [
  { id: 'lounge', name: '午后爵士', url: '/assets/uno/local-forecast-slower.mp3' },
  {
    id: 'calm', name: '舒缓', bpm: 76, progression: lounge,
    lead: 'sine', leadGain: .11,
    melody: [
      [[1,16,3],[5,12,2],[7,9,2]], [[2,14,3],[6,9,2]],
      [[0,11,3],[3,12,2],[6,16,3]], [[3,7,3]],
      [[1,9,2],[3,12,2],[5,17,3]], [[1,16,2],[4,14,3]],
      [[0,12,5],[6,7,2]], [],
      [[0,9,2],[3,12,2],[5,16,3]], [[2,17,2],[4,14,2],[7,9,2]],
      [[2,11,2],[5,7,2]], [[0,12,3],[4,16,2],[6,19,2]],
      [[1,17,3],[5,12,2]], [[0,9,2],[3,11,2],[6,14,2]],
      [[0,16,4],[5,12,3]], [[4,7,2]],
    ],
  },
  {
    id: 'bright', name: '欢快', bpm: 108, lead: 'sine', leadGain: .10,
    progression: [lounge[6],lounge[3],lounge[4],lounge[1],lounge[2],lounge[3],lounge[0],lounge[1]],
    melody: [
      [[0,16,2],[3,19,1],[4,21,2],[7,19,1]], [[1,16,2],[4,12,3]],
      [[0,14,1],[2,17,2],[5,21,2]], [[0,19,3],[4,14,2]],
      [[1,11,1],[2,12,2],[5,16,2]], [[0,19,1],[2,16,1],[4,12,2],[7,9,1]],
      [[0,12,3],[4,9,2]], [[1,11,2],[4,14,2]],
    ],
  },
  {
    id: 'groove', name: '律动', bpm: 92, lead: 'sine', leadGain: .105,
    progression: [lounge[3],lounge[4],lounge[1],lounge[6],lounge[0],lounge[2],lounge[4],[-8,-1,2,8]],
    melody: [
      [[0,9,2],[3,12,1],[6,16,2]], [[2,17,2],[5,12,2]],
      [[1,14,2],[4,11,2],[7,9,1]], [[2,7,3]],
      [[0,9,1],[3,12,2],[6,16,2]], [[1,11,2],[4,7,2]],
      [[0,5,2],[3,9,1],[5,12,2]], [[1,11,2],[4,8,2]],
    ],
  },
];

export function findBgmTrack(id) {
  return BGM_TRACKS.find((track) => track.id === id) || BGM_TRACKS[0];
}

const freq = (semitones) => 261.63 * (2 ** (semitones / 12));

export class UnoBgm {
  constructor({context = null, output = null} = {}) {
    this.shared = context;
    this.destination = output;
    this.trio = new Ensemble();
    this.generation = 0;
    this.ctx = null;
    this.master = null;
    this.timer = null;
    this.nextTime = 0;
    this.step = 0;
    this.playing = false;
    this.volume = 0.12;
    this.trackId = BGM_TRACKS[0].id;
    this.readVolume();
    this.readTrack();
  }

  get isOn() { return this.playing; }
  get tracks() { return BGM_TRACKS; }
  get track() { return findBgmTrack(this.trackId); }
  /** 八分音符时长随所选曲风的 BPM 变化。 */
  get stepDur() { return 60 / this.track.bpm / 2; }

  readVolume() {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (raw === null) return;
      const value = Number(raw);
      if (Number.isFinite(value)) this.volume = Math.min(0.5, Math.max(0, value));
    } catch { /* 隐私模式忽略 */ }
  }

  readTrack() {
    try {
      const id = window.localStorage.getItem(TRACK_STORE_KEY);
      if (id && BGM_TRACKS.some((track) => track.id === id)) this.trackId = id;
    } catch { /* 隐私模式忽略 */ }
  }

  setVolume(value) {
    this.volume = Math.min(0.5, Math.max(0, Number(value) || 0));
    if (this.stream) this.stream.level.gain.setTargetAtTime(this.volume, this.stream.ctx.currentTime, .047);
    else if (this.audio) this.audio.volume = this.volume;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
    try { window.localStorage.setItem(STORE_KEY, String(this.volume)); } catch { /* 忽略 */ }
  }

  /** 切换曲风；正在播放时从新曲子第一拍重新开始，返回生效后的 trackId。 */
  setTrack(id) {
    const next = findBgmTrack(id);
    if (this.trackId !== next.id) {
      const resume = this.playing;
      this.stop();
      this.trackId = next.id;
      if (resume) void this.start();
    }
    try { window.localStorage.setItem(TRACK_STORE_KEY, this.trackId); } catch { /* 忽略 */ }
    return this.trackId;
  }

  /** 切换开关；返回切换后是否正在播放。必须由用户手势触发。 */
  async toggle() {
    if (this.playing) { this.stop(); return false; }
    return this.start();
  }

  async start() {
    if (this.playing) return true;
    const generation = ++this.generation;
    if (this.track.url) {
      const url=this.track.url;
      const audio = new Audio(globalThis.UNO_LOCAL_FILES?.[url.split('/').at(-1)]||url);
      this.audio = audio;
      audio.loop = true;
      const ctx = this.shared?.();
      // Use the same volume and ducking control on touch browsers that
      // ignore HTMLMediaElement.volume changes.
      if (ctx?.createMediaElementSource) {
        try {
          const source = ctx.createMediaElementSource(audio);
          const level = ctx.createGain();
          level.gain.value = this.volume;
          source.connect(level);
          level.connect(this.destination?.() || ctx.destination);
          this.stream = {source,level,ctx};
        } catch { this.stream = null; }
      }
      if (!this.stream) audio.volume = this.volume;
      this.playing = true;
      try { await audio.play(); return this.audio === audio; }
      catch {
        if (this.audio !== audio) return false;
        this.stop();
        this.trackId = 'calm';
        return this.start();
      }
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    try {
      if (!this.ctx) {
        this.ctx = this.shared?.() || new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        // 轻低通，让合成音色柔和一点，不刺耳。
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 8200;
        this.master.connect(filter);
        filter.connect(this.destination?.() || this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      await this.trio.load(this.ctx);
      if (generation !== this.generation) return false;
    } catch { return false; }
    this.fadeVoices();
    this.playing = true;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    this.schedule();
    return true;
  }

  stop() {
    this.generation++;
    if (this.stream) {
      this.stream.source.disconnect();
      this.stream.level.disconnect();
      this.stream = null;
    }
    if (this.audio) { this.audio.pause(); this.audio = null; }
    if (this.timer) { window.clearInterval(this.timer); this.timer = null; }
    this.playing = false;
    this.fadeVoices();
  }

  dispose() {
    this.stop();
    if (this.ctx) {
      try { if (this.ctx !== this.shared?.()) void this.ctx.close(); } catch { /* 忽略 */ }
      this.ctx = null;
      this.master = null;
    }
  }

  schedule() {
    if (!this.playing || !this.ctx) return;
    if (this.nextTime < this.ctx.currentTime - .1) this.nextTime = this.ctx.currentTime + .03;
    const horizon = this.ctx.currentTime + LOOKAHEAD;
    while (this.nextTime < horizon) {
      this.playStep(this.step, this.nextTime);
      this.nextTime += this.stepDur;
      this.step += 1;
    }
  }

  fadeVoices() {
    this.trio.release();
    if (this.bus && this.ctx) {
      const now = this.ctx.currentTime;
      this.bus.gain.setTargetAtTime(0, now, .025);
      const old = this.bus;
      window.setTimeout(() => old.disconnect(), 180);
    }
    this.bus = null;
  }

  playStep(step, time) {
    const track = this.track;
    if (this.trio.samples) {
      if (!this.bus) {
        this.bus = this.ctx.createGain();
        this.bus.connect(this.master);
      }
      this.trio.step(this.ctx,this.bus,track,step,time,this.stepDur);
      return;
    }
    // Original lightweight piano as a fallback if the bank could not load.
    const bar = Math.floor(step / 8);
    const [root, ...voicing] = track.progression[bar % track.progression.length];
    const beat = step % 8;
    const d = this.stepDur;
    const soft = track.id === 'calm', swing = track.id === 'groove';
    const at = time + (swing && beat % 2 ? d * .13 : 0);
    if (beat === 0 || (!soft && beat === 4)) {
      this.tone(freq(root - 12 + (beat ? 7 : 0)), at, d * (soft ? 6 : 3), .115, .032);
    }
    if (beat === 0 || (!soft && beat === 5)) {
      voicing.forEach((note,i) => this.key(note, at + i * (soft ? .047 : .018),
        d * (soft ? 7 : 3), beat ? .024 : .038));
    }
    const notes = track.melody[bar % track.melody.length];
    for (const [start, pitch, length] of notes) {
      if (beat !== start) continue;
      const duration = d * (length + (soft ? 2 : .9));
      this.key(pitch, at, duration, track.leadGain * (beat % 2 ? .86 : 1));
      if (soft && length >= 3) this.key(pitch, at + d * 1.5, duration * .75, .017);
    }
    if (swing && (beat === 0 || beat === 5)) this.tone(66, at, .26, .105, .008);
  }

  // 电钢琴的基音延续，泛音先衰减，留出人声频段。
  key(note, at, duration, gain) {
    const hz = freq(note);
    this.tone(hz, at, duration, gain, .015);
    this.tone(hz * 2.002, at, duration * .55, gain * .22, .009);
    this.tone(hz * 3.003, at, duration * .28, gain * .065, .006);
  }

  tone(hz, time, duration, gain, attack) {
    if (!this.ctx || !this.master) return;
    if (!this.bus) {
      this.bus = this.ctx.createGain();
      this.bus.connect(this.master);
    }
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.frequency.setValueAtTime(hz, time);
    env.gain.setValueAtTime(0, time);
    env.gain.linearRampToValueAtTime(gain, time + attack);
    env.gain.exponentialRampToValueAtTime(gain * .35, time + duration * .34);
    env.gain.exponentialRampToValueAtTime(.0001, time + duration);
    osc.connect(env);
    env.connect(this.bus);
    osc.start(time);
    osc.stop(time + duration + .01);
  }
}
