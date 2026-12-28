import { VOICE_LINES } from './voice-lines.js';
import { voicePreset, voiceBank, introBytes } from './voice-bank.js';
import { CLIPS } from './clips.js';
import { COLOR_LABELS, KIND_LABELS } from '../../../../../shared/src/uno.js';

const STORE_KEY = 'nhrc-uno-announce';

/** 牌面转口语：数字牌「蓝4」「红5」，功能牌「黄加二」「加四」。 */
export function cardSpeech(card) {
  if (!card) return '';
  const color = card.color ? (COLOR_LABELS[card.color] || '') : '';
  if (card.kind === 'number') return `${color}${card.value}`;
  const kind = KIND_LABELS[card.kind] || '';
  return `${color}${kind}`.trim() || '万能牌';
}

/** 用中文谐音而非英文字母，确保中文嗓音读出「乌诺」而不是逐个念字母。 */
export const UNO_SPEECH = '乌诺';
export function unoSpeech() { return UNO_SPEECH; }

const VOLUME_KEY = STORE_KEY + '-volume';
const legacy = new Set(['classic']);


export class UnoAnnouncer {
  constructor({ onStatus = () => {}, onSpeaking = () => {}, context = null, output = null, preset = 'classic', detail = true, defaultOn = false } = {}) {
    this.speaking=onSpeaking;this.shared=context;this.destination=output;
    this.current=null;this.pending=null;
    this.onStatus = onStatus;
    this.preset=voicePreset(preset);this.detail=detail;
    this.roundRobin=new Map();this.version=0;
    this.enabled=defaultOn;
    this.volume = .65;
    this.conversation = 1;
    this.supported = Boolean(window.AudioContext || window.webkitAudioContext || window.speechSynthesis);
    try {
      const saved = localStorage.getItem(VOLUME_KEY);
      if (saved !== null && Number.isFinite(Number(saved))) this.volume = Math.max(0, Math.min(1, Number(saved)));
      const savedMode=localStorage.getItem(STORE_KEY);
      if(savedMode!==null)this.enabled=savedMode==='on';
    } catch { /* private browsing */ }
    if(!this.supported)this.enabled=false;
    this.unlock = () => this.prepare();
    if (this.enabled && !this.shared) {
      window.addEventListener('pointerup', this.unlock, { once: true });
    }
  }

  get status() {
    if (!this.supported) return '语音播报 · 不支持';
    return this.enabled ? '语音播报 · 开' : '语音播报 · 关';
  }

  clearBank() {
    this.version++;
    this.request?.abort();
    this.request=null;
    this.buffer=null;this.loading=null;this.retryAt=0;this.short=false;
  }

  setPreset(preset) {
    const id=voicePreset(preset);
    if(this.preset===id)return;
    this.stop();
    this.clearBank();
    this.preset=id;
    this.roundRobin.clear();
    this.prepare();
  }

  setDetail(value) {
    this.stop();this.detail=Boolean(value);
    if(this.full&&this.short){
      this.clearBank();
      this.prepare();
    }
  }

  get full(){return legacy.has(this.preset)||this.detail;}

  // The complete mode retains colour and action. Highlights leave the
  // numerical plays to the sound of the original cards.
  actionSpeech(card) {
    if(!card)return '';
    if(this.full)return cardSpeech(card);
    return card.kind==='number'?'':KIND_LABELS[card.kind]||'';
  }
  clipFor(key) {
    if(legacy.has(this.preset))return CLIPS[key];
    const list=VOICE_LINES[this.preset]?.[key];
    if(!list?.length)return null;
    const n=this.roundRobin.get(key)||0;
    this.roundRobin.set(key,(n+1)%list.length);
    return list[n%list.length];
  }

  prepare(forceFull=false) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio || !this.enabled || !this.volume) return;
    try {
      if (!this.ctx) {
        this.ctx = this.shared?.() || new Audio({ latencyHint: 'interactive' });
        this.gain = this.ctx.createGain();
        this.gain.gain.value = this.volume * this.conversation;
        this.gain.connect(this.destination?.()||this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
      if (!this.loading && !this.buffer && (!this.retryAt || performance.now()>=this.retryAt)) {
        const version=this.version,ctx=this.ctx;
        this.short=!this.full&&!forceFull&&!globalThis.UNO_LOCAL_FILES;
        this.request=new AbortController();
        this.loading = voiceBank(this.preset,this.short,this.request.signal)
          .then(bytes=>{
            if(version!==this.version)return null;
            // A server without byte range support may already have sent everything.
            if(this.short&&bytes.byteLength>introBytes(this.preset))this.short=false;
            return ctx.decodeAudioData(bytes);
          })
          .then(buffer=>{if(version===this.version){this.buffer=buffer;this.loading=null;}})
          .catch(()=>{if(version===this.version){this.loading=null;this.retryAt=performance.now()+6500;}});

      }
    } catch { /* Browser speech remains available as fallback. */ }
  }

  // Preserve a player's saved slider while people at the table talk.
  setConversation(talking) {
    const next=talking?.42:1;
    if(this.conversation===next)return;
    this.conversation=next;
    if(this.gain)this.gain.gain.setTargetAtTime(this.volume*next,this.ctx.currentTime,talking?.032:.155);
  }

  setVolume(value) {
    this.volume = Math.min(1, Math.max(0, Number(value) || 0));
    if (this.gain) this.gain.gain.setTargetAtTime(this.volume * this.conversation, this.ctx.currentTime, .008);
    if (!this.volume) this.stop();
    try { localStorage.setItem(VOLUME_KEY, String(this.volume)); } catch {}
  }

  toggle() {
    if (!this.supported) return false;
    this.enabled = !this.enabled;
    if (this.enabled) this.prepare();
    else this.stop();
    try { localStorage.setItem(STORE_KEY, this.enabled ? 'on' : 'off'); } catch {}
    this.onStatus(this.status);
    return this.enabled;
  }

  stop() {
    this.pending=null;this.current=null;
    clearTimeout(this.gap);
    if(this.source){
      const node=this.source;this.source=null;
      // Gate a deliberately interrupted preview at the source. Abruptly
      // disconnecting the shared bus would also click on the next preview.
      node.onended=null;
      if(node.previewGain){
        const gate=node.previewGain.gain,now=this.ctx.currentTime;
        gate.cancelScheduledValues(now);gate.setValueAtTime(gate.value,now);
        gate.linearRampToValueAtTime(0,now+.009);
        node.onended=()=>{node.disconnect();node.previewGain.disconnect();};
        node.stop(now+.012);
      }else{node.stop();node.disconnect();}
    }
    if(this.fallback){this.fallback=null;window.speechSynthesis?.cancel();}
    this.speaking(false);
  }

  dispose() {
    this.stop();
    this.enabled = false;
    this.clearBank();
    window.removeEventListener('pointerup', this.unlock);
    if (this.ctx && this.shared?.()!==this.ctx) void this.ctx.close().catch(() => {});
  }

  // Finish the word already playing. Only the latest not-yet-started
  // action may follow it. A delayed addendum must not outlive its turn.
  nextMove() {
    const item=this.current;
    if(!item)return;
    this.pending=null;
    item.then=null;
    // A manual preview can arrive while the room is active. Only the
    // *game* cue expires if downloading, decoding or waiting to start.
    if(item.preview)return;
    const waiting=!this.source&&!this.fallback;
    const scheduled=this.source&&item.startAt>this.ctx.currentTime;
    if(waiting||scheduled)this.stop();
  }

  say(text,delay=0,preview=false) {
    if(!this.enabled||!this.volume||!text||document.hidden)return;
    const item={text,preview,then:null,at:performance.now()+1000*delay};
    if(this.current){this.pending=item;return;}
    this.begin(item);
  }

  async begin(item) {
    this.current=item;
    const clip=this.clipFor(item.text);
    // A colour-specific audition may be requested even in highlights mode.
    const needsColour=/^[红黄绿蓝]/.test(item.text);
    if(clip&&needsColour&&this.short)this.clearBank();
    if(clip&&!this.buffer){
      this.prepare(needsColour);
      if(this.loading)await this.loading;
    }
    if(this.current!==item)return;
    if(!this.enabled||!this.volume||document.hidden){this.stop();return;}
    if(clip&&this.buffer&&this.ctx.state==='running'){
      const node=this.ctx.createBufferSource();
      node.buffer=this.buffer;
      if(this.ctx.createGain&&typeof this.ctx.currentTime==='number'){
        node.previewGain=this.ctx.createGain();
        node.connect(node.previewGain);node.previewGain.connect(this.gain);
      }else node.connect(this.gain);
      this.source=node;
      node.onended=()=>{
        node.disconnect();node.previewGain?.disconnect();
        if(this.source===node){this.source=null;this.advance(item);}
      };
      this.speaking(true);
      const delay=item.at?Math.max((item.at-performance.now())*.001,0):0;
      item.startAt=delay?this.ctx.currentTime+delay:0;
      node.start(item.startAt,clip[0],clip[1]);
      return;
    }
    // Use local voices only. There is no request to a remote TTS service.
    const synth=window.speechSynthesis;
    const english=this.preset==='en';
    const match=english?/^en(?:[-_]|$)/i:/^zh[-_]CN/i;
    const voice=synth?.getVoices().find(v=>v.localService&&match.test(v.lang));
    if(!voice||!clip){this.advance(item);return;}
    const u=new SpeechSynthesisUtterance(clip[2]||item.text);
    u.voice=voice;u.lang=voice.lang;u.rate=1.12;u.volume=this.volume*this.conversation;
    this.fallback=u;
    u.onend=u.onerror=()=>{
      if(this.fallback===u){this.fallback=null;this.advance(item);}
    };
    this.speaking(true);
    synth.speak(u);
  }
  advance(item) {
    if(this.current!==item)return;
    this.gap=setTimeout(()=>{
      if(this.current!==item)return;
      const next=this.pending||(item.then?{text:item.then}:null);
      this.current=null;this.pending=null;
      if(next)this.begin(next);
      else this.speaking(false);
    },55);
  }
  afterCard(text,delay=0) {
    const main=this.pending||this.current;
    if(main)main.then=text;
    else this.say(text,delay);
  }

  uno() { this.say(unoSpeech()); }
  played(card,delay=0) { this.say(this.actionSpeech(card),delay); }
  verdict(ok){if(!legacy.has(this.preset))this.say(ok?'质疑成功':'质疑失败');}
  audition(key='加四') {this.stop();this.say(key,0,true);}
  oneCard() { this.say('还剩一张'); }
  win(name, isMe) { this.say(isMe ? '你赢了' : '对手获胜'); }
  lose() { this.say('你输了'); }
}
