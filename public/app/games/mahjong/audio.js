/* 瓷体共振、木托、桌毡和拨弦本地合成。瞬态叠加 Kenney Casino Audio (CC0) 的
 * 短碰撞采样，见 /assets/mahjong/sound-credits.txt。通过首次手势启动。
 * 只生成事件声，不循环、不读取录音设备。视觉降级与静音均不影响规则。
 */
import { requestBlob } from '../../core/api.js';

const MUTE_KEY = 'nhrc-mahjong-muted';
const TAU = 2 * Math.PI;
const voices = {
  // 频率、相对振幅和衰减时间。瓷片的泛音不构成整数倍关系。
  tap:  [[612,.25,.006],[1448,.25,.007],[1891,.33,.008],[2149,.37,.009],[2683,.26,.006],[3410,.23,.004],[4270,.26,.004],[6100,.15,.003]],
  edge: [[469,.17,.008],[978,.21,.006],[1546,.36,.009],[1930,.28,.008],[2864,.25,.007],[3220,.21,.006],[3938,.24,.004],[5111,.19,.005],[7562,.15,.003]],
  felt: [[142,.36,.021],[235,.36,.017],[479,.21,.009],[534,.26,.011],[763,.15,.012],[830,.28,.009],[1180,.15,.008],[2870,.08,.008]],
  wood: [[193,.50,.046],[399,.31,.028],[773,.27,.021],[1220,.14,.012],[2850,.05,.007]],
  pluck:[[293.66,.48,.34],[294.64,.11,.40],[588.2,.28,.21],[882.8,.19,.135],[1182,.05,.1],[1477,.081,.149],[1778,.077,.15],[2358,.05,.1]],
  chime:[[880,.36,.32],[1820,.11,.19],[2730,.12,.13],[4571,.04,.08]],
  slide:[],
  breath:[],
  bell:[[146.85,.34,.37],[212.4,.16,.39],[295,.23,.52],[297.7,.11,.45],[441.4,.17,.32],
    [618.7,.08,.23],[887.2,.07,.14],[1314,.062,.15],[1678,.046,.09]],
  drum:[[82,.51,.084],[117,.32,.12],[167,.15,.047],[243,.27,.054],[316,.099,.024],[598,.079,.03]],
};
function renderVoice(ctx, type) {
  const tonal = type === 'pluck' || type === 'chime' || type==='bell';
  const duration = tonal ? 1.9 : type==='breath' ? .4 : type==='drum' ? .6 : type === 'slide' ? .175 : .23;
  const sr = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.ceil(duration * sr), sr);
  const a = buffer.getChannelData(0);
  let random = 1420783, low = 0, high = 0, peak = .0001;
  // 先写入有色摩擦噪声；固定种子使录屏与实机共用同一套样本。
  for (let i = 0; i < a.length; i++) {
    random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
    const n = random / 2147483648 - 1;
    const t = i / sr;
    low += .18 * (n - low);
    high += .041 * (n - high);
    if (type==='breath') {
      const phase=t/duration;
      const env=Math.sin(phase*Math.PI)**2;
      a[i]=(high*(1-phase)*2+(low-high)*.42*phase)*env*(.8+.14*Math.sin(72*phase));
    } else if (type === 'slide') {
      a[i] = (low - high) * Math.sin(Math.PI * t / duration) ** 2 *
        (.61 + .24 * Math.sin(117 * t) + .11 * Math.sin(249 * t) + .09 * Math.sin(653*t));
    } else {
      a[i] = tonal ? (.77*low-.69*high) * Math.exp(-t * 119)
        : type === 'felt' ? (low*2.41 + high*3.45) * Math.exp(-t * 125)
        : (.39 * n + 1.8 * low -.8*high) * Math.exp(-t * 171);
    }
  }
  for (const [hz, level, decay] of voices[type]) {
    const step = Math.exp(-1 / (decay * sr));
    const angle = TAU * hz / sr;
    let gain = level;
    const offset=tonal ? 0 : .75*Math.sin(hz);
    const bend=type==='drum'?2.4 : tonal ? .000061*hz : .00039*hz;
    for (let i = 0; i < a.length && gain > .00005; i++, gain *= step) {
      a[i] += gain*Math.sin(angle*i+offset+bend*(1-Math.exp(-i/(sr*.012))));
    }
  }
  const fade = tonal ? .0018 : .00022;
  for (let i = 0; i < a.length; i++) {
    a[i] *= Math.min(1, i / (sr * fade), (a.length - 1 - i) / (sr * .026));
    peak = Math.max(peak, Math.abs(a[i]));
  }
  for (let i = 0; i < a.length; i++) a[i] /= peak;
  return buffer;
}

export function createAudio(root) {
  let ctx, master, room, disposed = false, muted = false;
  let lastHover = 0, variation = 0, foley = null, contacts = 0;
  const buffers = new Map();
  const active = new Set();
  try { muted = sessionStorage.getItem(MUTE_KEY) === '1'; } catch { /* private tab */ }
  const request = new AbortController();
  // 预取一个很小的声音图集。解码要等第一次手势，网络或解码失败自动使用合成层。
  const samples = window.AudioContext || window.webkitAudioContext
    ? requestBlob('/assets/mahjong/table.wav', { method: 'GET', signal: request.signal })
      .then(({ blob }) => blob.arrayBuffer()).catch(() => null) : null;

  function arm() {
    if (disposed || muted || document.hidden) return;
    try {
      if (!ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        ctx = new Audio({ latencyHint: 'interactive' });
        samples?.then(bytes => {
          if (!bytes || disposed) return;
          return ctx.decodeAudioData(bytes).then(buffer => { if (!disposed) foley=buffer; });
        }).catch(()=>{});
        master = ctx.createGain();
        master.gain.value = .78;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -9;
        limiter.knee.value = 6;
        limiter.ratio.value = 5;
        limiter.attack.value = .002;
        limiter.release.value = .18;
        master.connect(limiter).connect(ctx.destination);
        // 两次很轻的早期反射，落牌后迅速收尾。
        room = ctx.createGain();
        for (const sec of [.021,.045]) {
          const delay = ctx.createDelay(.1); delay.delayTime.value = sec;
          const volume = ctx.createGain(); volume.gain.value = sec < .03 ? .082 : .042;
          const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 3800;
          room.connect(delay).connect(filter).connect(volume).connect(master);
        }
      }
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') void ctx.resume().catch(() => {});
    } catch { /* 无声环境照常对局。 */ }
  }

  function play(type, volume, delay = 0, pitch = 1, pan = 0) {
    if (!master || !ctx || ctx.state === 'closed' || muted || document.hidden || disposed || active.size >= 52) return;
    const sample=typeof type==='number';
    if (sample && !foley) return;
    if (!sample && !buffers.has(type)) buffers.set(type, renderVoice(ctx, type));
    const source = ctx.createBufferSource();
    source.buffer = sample ? foley : buffers.get(type);
    source.playbackRate.value = pitch;
    const amp = ctx.createGain();
    amp.gain.value = volume;
    let node = source.connect(amp);
    if (pan && ctx.createStereoPanner) {
      const stereo = ctx.createStereoPanner();
      stereo.pan.value = Math.max(-.8, Math.min(.8, pan));
      node = node.connect(stereo);
    }
    node.connect(master);
    node.connect(room);
    active.add(source);
    source.onended = () => active.delete(source);
    if (sample) source.start(ctx.currentTime + delay, type*.25, type===7 ? .5 : type===13 ? 1 : type===17 ? 3.75 : .25);
    else source.start(ctx.currentTime + delay);
  }
  function melody(notes, power, pan = 0) {
    notes.forEach(([tone, t, scale = 1], i) => {
      play('pluck', power * scale, t, 2 ** (tone / 12), pan + (i % 2 ? .08 : -.08));
    });
  }
  function cue(event, pan = 0) {
    if (disposed || muted || !ctx || document.hidden) return;
    const pitch = [1,.964,1.031,.985,1.046,.972][variation++ % 6];
    switch (event) {
      case 'hover':
        if (performance.now() - lastHover < 86) return;
        lastHover = performance.now();
        play(foley ? 4 : 'edge', .057, 0, 1.02 * pitch, pan);
        break;
      case 'switch':
        play('tap', .17, 0, 1.02, pan);
        melody([[pan > 0 ? 7 : 2,.024],[pan > 0 ? 12 : 9,.089,.62]], .14, pan);
        break;
      case 'press': play('wood', .16, 0, 1.22); play('tap', .094, .004, .87); break;
      case 'deal':
        stopAll();
        melody([[-5,0,.77],[2,.126,.74],[7,.255],[12,.439,.76]], .18);
        play(13,.33,0,1.38,-.13);
        play(7,.15,.024,.79,-.19);
        play(6,.19,.261,.89,.27);
        for (let i = 0; i < 14; i++) {
          const time=.053 + i*.026 + .006*Math.sin(17*i);
          const position=-.55+i*.076;
          play(foley && i%3 ? (i%5+1) : 'edge', .15 + i%3*.023, time, .77 + (i*7%11)*.034, position);
          if (i%3===0) play('felt',.145,time+.009,.85 + (i*7%9)*.03,position*.6);
        }
        play('slide',.121,.103, .75);
        play('felt',.26,.44,.91);
        break;
      case 'lift':
        play([5,2,4,3][contacts%4],.076,0,.892*pitch,pan);
        play('edge',foley ? .045 : .159,.002,1.03*pitch,pan);
        play('slide',.038,.003,1.26*pitch,pan*.55);
        break;
      case 'land': {
        // 落下时先由一角接触桌毡，随后另一边扣下。轻微二次回弹与视觉落点同步。
        const take=contacts++%5;
        const hit=[.84,.91,.78,.86,.96][take]*pitch;
        const second=[.012,.008,.014,.005,.011][take];
        const force=[1,.92,1.06,.9,1.03][take];
        play([11,9,12,10,9][take],[.47,.46,.45,.349,.42][take]*force,0,.99*pitch,pan*.44);
        play(take===2 ? 1 : 0,.15*force,0,hit,pan*.23);
        play([1,3,2,5,4][take],.146*force,second,.87*hit,pan*.23);
        play('edge',foley ? .082 : .27,0,.901*pitch,pan*.19);
        play('felt',foley ? .18 : .425,.001,.97*hit,pan*.25);
        play('wood',.119*force,.003,.79*hit,pan*.12);
        play('tap',foley ? .101 : .29,second,1.04/pitch,pan*.13);
        play('felt',.104,.015,.83*pitch,0);
        play('edge',.078,.032+second,.936/pitch,pan*.13);
        play('slide',.022,.004,1.93,pan*.12);
        break;
      }
      case 'draw': play('slide', .049, .08, pitch, pan); play(foley ? 6 : 'edge', .21, .116, 1.05 * pitch, pan); break;
      case 'ready': melody([[7,0],[14,.115,.58]], .12); break;
      case 'pass': play('wood', .165, 0, 1.4 * pitch); break;
      case 'warning': play('wood', .18, 0, .88); play('wood', .14, .11, .69); break;
      case 'chi': case 'peng': case 'gang': {
        const hard = event === 'gang';
        play('breath',hard ? .159:.097,0,hard?1.22:1.55,pan);
        if (hard) play('bell',.128,.161,.75,pan*.4);
        play('drum',hard ? .32:event==='peng' ? .22:.11,.138,hard ? .83:event==='peng'?1.19:1.7,pan*.73);
        const count = hard ? 4 : 3;
        for (let i = 0; i < count; i++) play(foley ? i+1 : i%2 ? 'tap' : 'edge', .27, .046 * i, .8 + .105 * i,pan);
        play('wood', hard ? .38 : .24, .04 * count, hard ? .73 : .93, pan);
        melody(event === 'chi' ? [[4,.07],[7,.16]] : hard ? [[-5,.05],[2,.11],[7,.17],[14,.23]] : [[0,.07],[9,.18]], .17, pan);
        break;
      }
      case 'settle':
        play(12,.34,0,1.13*pitch,pan);
        play(foley?2:'edge',.17,0,.91*pitch,pan);
        play('felt',.21,.007,.86,pan);
        break;
      case 'win':
        play('wood',.24,0,.79,pan);
        play('drum',.20,0,1.18,pan);
        melody([[0,0],[7,.082],[12,.154,.94],[14,.235,.66]],.19,pan);
        break;
      case 'finale':
        play('drum',.285,0,.94);
        play('breath',.134,.028,.84,-.22);
        if (foley) { play(17,.59,.03); break; }
        play('bell',.206,.11,1,.16);
        play('chime',.092,1.21,1.332,-.23);
        play('wood', .29, 0, .7);
        melody([[-12,0,.77],[-5,.01],[0,.086],[2,.157],[7,.235],[9,.304],[14,.44],[19,.56,.81],[7,.64,.68],[12,.90,.74],[0,.914,.71]], .23);
        play('chime', .109, .56, 1);
        break;
      case 'drawGame': melody([[7,0],[2,.21],[0,.48,.78]], .17); break;
    }
  }
  function stopAll() {
    for (const source of active) { try { source.stop(); } catch { /* already ended */ } }
    active.clear();
  }
  function visibility() {
    if (document.hidden) {
      stopAll();
      if (ctx?.state === 'running') void ctx.suspend().catch(() => {});
    } else if (ctx) arm();
  }
  function toggle() {
    if (disposed) return;
    muted = !muted;
    try { sessionStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* private tab */ }
    if (muted) stopAll();
    else { arm(); cue('press'); }
    root.dispatchEvent(new CustomEvent('mj-audiochange'));
  }
  function key(event) {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.target?.closest?.('input,textarea,[contenteditable]')) return;
    if (event.key?.toLowerCase() === 'm' && (root.contains(event.target) || document.activeElement === document.body)) {
      toggle();
    } else if (root.contains(event.target) && ['Enter', ' '].includes(event.key)) arm();
  }
  root.addEventListener('pointerdown', arm, { capture: true });
  document.addEventListener('keydown', key);
  document.addEventListener('visibilitychange', visibility);
  return {
    cue, arm, toggle, get muted() { return muted; },
    dispose() {
      disposed = true;
      request.abort();
      foley=null;
      stopAll();
      buffers.clear();
      root.removeEventListener('pointerdown', arm, true);
      document.removeEventListener('keydown', key);
      document.removeEventListener('visibilitychange', visibility);
      if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
    },
  };
}
