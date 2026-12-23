import {UnoAnnouncer} from './announce.js';
import {UnoBgm,BGM_TRACKS} from './bgm.js';
import {TableFoley} from './foley.js';
import {asset,store,limit,toast,reduceMotion} from './common.js';

export const tracks=[{id:'wutong',name:'梧桐小夜曲 · 随局变化'},...BGM_TRACKS];
const clamp=v=>limit(Number(v)||0,0,1);
export class Sound {
 constructor(changed){
   this.change=changed;this.music=new UnoBgm({context:()=>this.ctx,output:()=>this.output});this.foley=new TableFoley(this);
   this.calls=new UnoAnnouncer({
     context:()=>this.ctx,output:()=>this.output,
     preset:store('narrator')||'zh',detail:store('detail')===true,defaultOn:true,
     onSpeaking:on=>{
     if(this.narrating!==on){this.narrating=on;this.mix();this.change?.();}
   }});
   this.song=tracks.find(t=>t.id===store('song'))||tracks[0];
   this.bgm=clamp(store('bgm')??.46);this.sfx=clamp(store('sfx')??.68);
   this.intensity=0;this.enabled=false;this.wanted=store('music')===true;this.speakers=new Set();this.cueUntil=0;this.epoch=0;
   const onInput=event=>{
     // The music button owns this gesture. Auto-resuming on pointerup before
     // its click would immediately pause a saved track on the first tap.
     if(document.hidden||event.target?.closest?.('[data-action="music"]')||
        document.getElementById?.('app')?.inert)return;
     this.unlock();
   };
   // Some mobile devices spend a few hundred ms opening an audio output.
   // Never block the start of a gesture or turn a quick swipe into a long press.
   document.addEventListener('pointerup',onInput,{passive:true,capture:true});
   document.addEventListener('keydown',onInput);
   document.addEventListener('visibilitychange',()=>{
     if(document.hidden){
       this.reset();this.speakers.clear();this.pause();
       if(this.ctx?.state==='running')void this.ctx.suspend().catch(()=>{});
     }else if(this.touched)this.unlock();
   });
 }
 unlock(){
   this.touched=true;
   const Ctx=window.AudioContext||window.webkitAudioContext;
   if(Ctx&&!this.ctx){
     try{
       const ctx=this.ctx=new Ctx({latencyHint:'interactive'});
       this.program=ctx.createGain();this.effects=ctx.createGain();
       this.finaleGain=ctx.createGain();this.finaleGain.gain.value=this.intensity;
       this.finaleGain.connect(this.program);
       this.program.gain.value=0;this.effects.gain.value=.55*this.sfx;
       this.output=ctx.destination;
       if(ctx.createDynamicsCompressor){
          const guard=ctx.createDynamicsCompressor();
          guard.threshold.value=-4;guard.ratio.value=7;guard.knee.value=5;
          guard.attack.value=.003;guard.release.value=.135;
          guard.connect(ctx.destination);this.output=guard;
       }
       this.program.connect(this.output);this.effects.connect(this.output);
     }catch{this.ctx=null;}
   }
   if(this.ctx?.state==='suspended')void this.ctx.resume().catch(()=>{});
   this.foley.ready();
   if(this.calls.enabled)this.calls.prepare();
   if(this.wanted&&!this.enabled&&!this.loading)void this.start();
 }
 async start(){
   const epoch=++this.epoch;this.loading=true;this.change?.();
   try{
     if(globalThis.UNO_AUDIO_PENDING){
       await globalThis.UNO_AUDIO_PENDING;
       if(epoch!==this.epoch||!this.wanted)return;
     }
     if(this.song.id==='wutong'&&this.ctx){
       if(!this.bed)this.bed=fetch(asset('wutong.wav')).then(r=>r.arrayBuffer()).then(d=>this.ctx.decodeAudioData(d));
       if(!this.finale)this.finale=fetch(asset('wutong-finale.wav')).then(r=>r.arrayBuffer()).then(d=>this.ctx.decodeAudioData(d)).catch(()=>null);
       const [bed,finale]=await Promise.all([this.bed,this.finale]);
       if(this.epoch!==epoch||!this.wanted)return;
       const at=this.ctx.currentTime+.021;
       const layer=this.ctx.createBufferSource();layer.buffer=bed;layer.loop=true;layer.connect(this.program);
       layer.start(at,this.offset||0);this.started=at-(this.offset||0);this.layer=layer;
       // The two stems always share a sample-aligned start. No tempo changes
       // and no new decode at the moment someone reaches the last two cards.
       if(finale&&Math.abs(bed.duration-finale.duration)<.001){
         const track=this.ctx.createBufferSource();track.buffer=finale;track.loop=true;
         track.connect(this.finaleGain);track.start(at,this.offset||0);this.accent=track;
       }
     }else{
       this.mix();
       this.music.setTrack(this.song.id==='wutong'?'calm':this.song.id);
       if(!await this.music.start())throw new Error('audio');
       if(epoch!==this.epoch)return;
       if(this.music.trackId!==this.song.id)this.song=this.music.track;
     }
     this.enabled=true;this.mix();
   }catch{
     if(epoch===this.epoch){this.bed=null;this.wanted=false;this.enabled=false;store('music',false);toast('未能播放，请点击音符重试');}
   }finally{if(epoch===this.epoch){this.loading=false;this.change?.();}}
 }
 pause(){
   ++this.epoch;this.loading=false;this.enabled=false;
   if(this.layer){
     const now=this.ctx.currentTime,layer=this.layer,accent=this.accent;
     this.offset=Math.max(0,now-this.started)%layer.buffer.duration;
     this.program.gain.setTargetAtTime(0,now,.006);
     for(const src of [layer,accent]){
       if(!src)continue;
       src.onended=()=>src.disconnect();
       src.stop(now+.03);
     }
     this.layer=null;this.accent=null;
   }
   this.music.stop();this.change?.();
 }
 toggle(value=!(this.enabled||this.loading)){
   this.wanted=!!value;store('music',this.wanted);
   if(this.wanted)this.unlock();else this.pause();
   this.change?.();
 }
 track(id){
   const item=tracks.find(t=>t.id===id);if(!item)return;
   this.pause();this.offset=0;this.song=item;store('song',id);this.mix();
   this.toggle(true);
 }
 volume(key,amount){
   const v=clamp(amount);
   if(key==='call'){this.calls.setVolume(v);return;}
   if(!['sfx','bgm'].includes(key))return;
   this[key]=v;store(key,v);this.mix();
   if(key==='sfx'){if(!v)this.foley.stop();else this.foley.ready();}
 }
 progress(view){
   const few=view.phase==='playing'?Math.min(...view.seats.filter(s=>!s.finished).map(s=>s.handCount)):7;
   const level=few===1?1:few===2?.62:few===3?.27:0;
   if(this.intensity===level)return;
   this.intensity=level;
   if(this.finaleGain)this.finaleGain.gain.setTargetAtTime(level,this.ctx.currentTime,level?.29:.47);
 }
 tap(closing=false){this.foley.tap(closing);}
 reset(){
   this.foley.stop();this.calls.stop();clearTimeout(this.duckTimer);this.cueUntil=0;this.mix();
 }
 setNarrator(id){
   this.calls.setPreset(id);store('narrator',this.calls.preset);
 }
 setDetail(value){
   this.calls.setDetail(value);store('detail',this.calls.detail);
 }
 audition(key){
   if(!this.calls.enabled)this.calls.toggle();
   this.unlock();
   this.calls.audition(key);
 }
 speaking(seat,live){
   const active=this.speakers.size>0;
   if(seat==null)this.speakers.clear();else if(live)this.speakers.add(seat);else this.speakers.delete(seat);
   if(active!==!!this.speakers.size)this.mix();
 }
 mix(){
   this.calls.setConversation(!!this.speakers.size);
   const duck=this.speakers.size? .25 :(this.narrating||performance.now()<this.cueUntil)? .398 :1;
   if(this.ctx){
     this.program.gain.setTargetAtTime(this.layer?this.bgm*.63*duck:0,this.ctx.currentTime,duck<1? .038 :.18);
     this.effects.gain.setTargetAtTime(this.sfx*(this.speakers.size?.236:this.narrating?.49:.55),this.ctx.currentTime,.04);
   }
   const m=this.music,level=this.bgm*(this.song.id==='lounge'?.329:.46)*duck;
   m.volume=level;
   if(m.master)m.master.gain.setTargetAtTime(level,m.ctx.currentTime,.08);
   if(m.stream)m.stream.level.gain.setTargetAtTime(level,m.stream.ctx.currentTime,.065);
   else if(m.audio){try{m.audio.volume=level;}catch{}}
 }
 duck(ms){
   this.cueUntil=performance.now()+ms;this.mix();
   clearTimeout(this.duckTimer);this.duckTimer=setTimeout(()=>this.mix(),ms+16);
 }
 die(speed,seat,count){this.foley.die(speed,seat,count);}
 verdict(final){
   this.foley.play(final?'first':'tie',0,.73);
   if(final&&this.sfx)this.duck(530);
 }
 trigger(e,v,held=false){
   if(!e||document.hidden||!this.touched)return;
   const shout=e.type==='uno',played=e.type==='play',special=played&&e.kind!=='number';
   const flat=reduceMotion()||['eco','flat'].includes(document.getElementById('app')?.dataset.graphics);
   // Match the impact at 78.9% of the card's 3D flight. On the static
   // renderer the card is already face up and the sound follows immediately.
   const land=flat?.047:(special?.54:.409)*.789;
   this.calls.nextMove();
   this.foley.event(e,v,land,held);
   if((special||shout||e.ended||e.type==='challenge')&&this.sfx)this.duck(e.ended?1080:552);
   if(played){
     // Leave the first paper transient clear, without queueing any
     // delay behind the previous call when turns advance quickly.
     this.calls.played(e.card,flat?.012:.073);
     if(e.says&&this.calls.full)this.calls.afterCard('还剩一张');
   }else if(shout)this.calls.uno();
   else if(e.type==='challenge')this.calls.verdict(e.ok);
   if(e.ended)this.calls.afterCard(v.winner===v.seat?'你赢了':'对手获胜',land+.04);
 }
}
