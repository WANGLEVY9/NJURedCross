import { FOLEY } from './foley-bank.js';
import { asset,limit,seatSpot } from './common.js';

// Keep just one decoded bank. A late decode may miss a tiny UI tap but must
// never replay an old hand, an earlier bounce or a discarded scene.
export class TableFoley {
 constructor(bus){
   this.bus=bus;
   this.nodes=new Set();this.generation=0;this.last=new Map();
 }
 ready(){
   const {ctx,sfx}=this.bus;
   if(!ctx||!sfx||this.bank||this.loading||performance.now()<(this.retry||0))return;
   const load=()=>fetch(asset('tabletop.wav'));
   this.loading=(globalThis.UNO_AUDIO_PENDING?.then(load) || load()).then(r=>{
     if(!r.ok)throw Error('tabletop');
     return r.arrayBuffer();
   }).then(bytes=>ctx.decodeAudioData(bytes)).then(buf=>{this.bank=buf;})
    .catch(()=>{this.retry=performance.now()+2500;}).finally(()=>{this.loading=null;});
 }
 stop(){
   this.generation++;
   for(const n of this.nodes){
     n.onended=null;
     try{n.stop();}catch{}
     n.disconnect();
   }
   this.nodes.clear();
 }
 next(family,size){
   // Shuffle without adjacent repeats: timbre changes, not the game result.
   const last=this.last.get(family);
   const i=last==null?Math.floor(Math.random()*size):(last+1+Math.floor(Math.random()*(size-1)))%size;
   this.last.set(family,i);
   return family+i;
 }
 play(name,delay=0,volume=1,x=0,rate=1,endX=x){
   const {ctx,sfx}=this.bus;
   if(!ctx||!sfx||!FOLEY[name]||volume<=0||document.hidden)return;
   const epoch=this.generation,goal=performance.now()+delay*1000;
   const start=()=>{
     const wait=(goal-performance.now())*.001;
     if(wait<-.155||!this.bank||epoch!==this.generation||!this.bus.sfx||document.hidden||this.nodes.size>=20)return;
     const [offset,duration]=FOLEY[name];
     const source=ctx.createBufferSource(),amp=ctx.createGain(),at=ctx.currentTime+Math.max(0,wait);
     source.buffer=this.bank;
     source.playbackRate.value=limit(rate,.65,1.6);
     amp.gain.value=limit(volume,0,1.5);
     source.connect(amp);
     let stereo=null;
     if(ctx.createStereoPanner){
        stereo=ctx.createStereoPanner();
        stereo.pan.setValueAtTime(limit(x,-.87,.87),at);
        if(endX!==x)stereo.pan.linearRampToValueAtTime(limit(endX,-.87,.87),at+duration*.86/rate);
        amp.connect(stereo);stereo.connect(this.bus.effects);
     }else amp.connect(this.bus.effects);
     source.onended=()=>{source.disconnect();amp.disconnect();stereo?.disconnect();this.nodes.delete(source);};
     this.nodes.add(source);source.start(at,offset,duration);
   };
   if(this.bank)start();
   else{this.ready();this.loading?.then(start);}
 }
 tap(closing){
   const now=performance.now();
   if(now-(this.tapAt??-90)<66)return;
   this.tapAt=now;
   this.play(closing?'close':this.next('tap',3),0,.41,0,.978+.042*Math.random());
 }
 lift(returning=false){
   this.play(this.next(returning?'slip':'lift',returning?6:3),0,returning?.44:.55,0,returning?.947:1.015);
 }
 place(delay=0,amount=.94){
   this.play(this.next('place',4),delay,amount,0,.977+.046*Math.random());
 }
 deal(i){
   const now=performance.now();
   if(now-(this.dealtAt??-100)<53)return;
   this.dealtAt=now;
   this.play(this.next('slip',6),0,.41,(i-3)*.106,.97+i*.016);
 }
 die(speed,seat,count){
   const now=performance.now(),k=limit(speed*.028,.08,1);
   if(now-(this.knockAt??-106)<(k<.3?52:24))return;
   this.knockAt=now;
   const pan=(seat/Math.max(1,count-1)-.5)*1.1;
   this.play(this.next('die',4),0,.12+.74*k,pan,1.025+.041*seat-.094*k+.024*Math.random());
 }
 event(e,v,land,held){
   const panFor=i=>({west:-.46,east:.46,north:.026,home:0})[seatSpot(i,v)]||0;
   const origin=panFor(e.who);
   const played=e.type==='play',special=played&&e.kind!=='number';
   const score=this.bus.calls.enabled&&this.bus.calls.volume?.72:.88;
   if(played){
     if(!held)this.play(this.next('lift',3),0,.78,origin,.952+.072*Math.random(),0);
     this.place(land,special?1.065:.895);
     const at=Math.max(.016,land-.04);
     if(e.kind==='reverse'){
       const side=e.direction<0?-1:1;
       this.play('reverseA',Math.max(0,at-.157),.74,-side*.63,1,side*.45);
       this.play('reverseB',at+.044,score,side*.58,1,-side*.47);
     }else if(special){
       this.play(({wild4:'four',draw2:'two',wild:'wild',skip:'skip'})[e.kind],at+.054,score);
     }
   }else if(e.type==='uno')this.play('uno',.23,score,origin*.48);
   else if(e.type==='challenge')this.play(e.ok?'right':'wrong',.019,score);
   else if(e.type==='pass')this.play('rest',.008,.45,origin);
   const n=Math.min(e.drawn||0,6);
   for(let i=0;i<n;i++){
     const target=panFor(e.target??e.who);
     this.play(this.next('slip',6),(played?.397:.009)+i*.062,
       n===1?.78:.53/Math.sqrt(1+i*.22),-.125,.955+i*.024+Math.random()*.028,target);
   }
   if(e.ended)this.play(v.winner===v.seat?'win':'end',Math.max(.28,land+.28),score*.95);
 }
}
