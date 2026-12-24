import { NOTES } from './instrument-bank.js';
import { asset } from './common.js';

// A short sampled instrument bank. The score lives in bgm.js. No samples
// are decoded, and no timers run, until one of the three scores is selected.
const pitches={piano:[53,61,69,77],harp:[55,59,65,69,72,76,79],bar:[65,72,79],plucked:[36,45],tine:[63,76]};
function instrument(name,note) {
  const list=pitches[name];
  if(!list)return name;
  const closest=list.reduce((a,b)=>Math.abs(a-note)<=Math.abs(b-note)?a:b);
  return name+closest;
}
function touch(n) {
  // Deterministic variations separate from the shuffle / AI random streams.
  const x=Math.sin(n*43.207+12.894)*5321.699;
  return (x-Math.floor(x))-.5;
}

export class Ensemble {
  constructor(){this.nodes=new Set();}
  async load(ctx){
    if(!this.loading){
      this.loading=fetch(asset('trio.wav')).then(r=>{
        if(!r.ok)throw Error('instruments');
        return r.arrayBuffer();
      }).then(bytes=>ctx.decodeAudioData(bytes)).then(buffer=>{this.samples=buffer;})
        .catch(()=>{this.loading=null;});
    }
    await this.loading;
    return !!this.samples;
  }
  strike(name,note,when,hold,level,side,seed){
    const {ctx,bus}=this;
    const [from,span,base]=NOTES[instrument(name,note)];
    const rate=Math.pow(2,(note-base)/12);
    const t=Math.max(when+touch(seed)*.013,ctx.currentTime);
    const duration=Math.min(span/rate,hold);
    const source=ctx.createBufferSource(),env=ctx.createGain();
    const pan=ctx.createStereoPanner?.();
    source.buffer=this.samples;source.playbackRate.value=rate;
    const mix=level*(1+touch(seed+31)*.123);
    const ramp=Math.min(.143,duration*.31);
    env.gain.setValueAtTime(mix,t);
    env.gain.setValueAtTime(mix,t+duration-ramp);
    env.gain.linearRampToValueAtTime(0,t+duration);
    source.connect(env);
    if(pan){
      pan.pan.value=side;
      env.connect(pan);pan.connect(bus);
    }else env.connect(bus);
    this.nodes.add(source);
    source.onended=()=>{
      this.nodes.delete(source);
      source.disconnect();env.disconnect();pan?.disconnect();
    };
    source.start(t,from,Math.min(span,duration*rate));
  }
  step(ctx,bus,track,step,time,d){
    this.ctx=ctx;this.bus=bus;
    const bar=Math.floor(step/8),beat=step%8,part=bar%8;
    const [root,...chord]=track.progression[bar%track.progression.length];
    const soft=track.id==='calm',swing=track.id==='groove';
    const onset=time+(beat%2===1?d*(swing?.137:soft?.058:.06):0);
    // Match the loudness of the two longer looped tracks at the same slider position.
    const trim=soft?4.27:3.27;
    const breathe=trim*(1+.083*Math.sin((bar+1)*.93)-.065*(part===7));
    let n=0;
    const play=(id,midi,gain,len,pan=0,lag=0)=>this.strike(id,midi,onset+lag,len,gain*breathe,pan,step*19+n++);
    const drum=(name,gain,x,lag=0)=>play(name,60,gain,.46,x,lag);
    const lead=soft?'piano':swing?'tine':'bar';
    const comp=soft?'harp':swing?'piano':'harp';
    if(beat===0||(!soft&&beat===4)){
      play('plucked',48+root+(beat?7:0),beat?.305:.419,d*(soft?5.2:2.8),-.066);
    }else if(swing&&beat===7&&part%2===1){
      const next=track.progression[(bar+1)%track.progression.length][0];
      play('plucked',48+next-1,.226,d*.79,-.063);
    }
    if(soft&&beat===4)play('harp',60+chord[1],.118,d*3.92,.21,.016);
    if(beat===0||(!soft&&beat===5)){
      const reverse=bar%4===2||beat===5;
      const shapes=reverse?[...chord].reverse():chord;
      for(const [index,pitch] of shapes.entries()){
        play(comp,60+pitch,beat?.107:soft?.148:.141,d*(soft?6.4:beat?1.79:2.87),
          -.29+.107*index,index*(soft?.044:.014));
      }
    }
    const notes=track.melody[bar%track.melody.length];
    for(const [start,pitch,length] of notes){
      if(beat!==start)continue;
      const lengthSec=d*(length+(soft?1.74:swing?1.03:1.26));
      play(lead,60+pitch,soft?.354:swing?.371:.366,lengthSec,.095,.009);
      if(swing)play('piano',60+pitch,.109,lengthSec*.91,-.096,.017);
      if(soft&&bar%4===2)play('harp',60+pitch,.069,lengthSec*.83,-.134,.041);
      if(soft&&length>=3)play('harp',60+pitch,.096,lengthSec*.71,-.22,d*1.36);
      if(!soft&&part===6&&beat===0)play('bar',60+pitch-12,.131,.41,-.176,.021);
    }
    if(soft){
      if(bar%16>=4&&beat===6)drum('brush',.065,.26);
    }else if(swing){
      if(beat===0||beat===5)drum('foot',.342,0);
      if(beat===2||beat===6){drum('brush',.144,.29);drum('rim',.119,-.17,.009);}
      if(beat%2&&!(beat===7&&part===7))drum('shaker',.113,-.265);
      if(beat===7&&part%4===3)drum('skin',.194,.28);
    }else{
      if(beat===0||beat===4)drum('foot',.235,0);
      if(beat===2||beat===6)drum('skin',beat===2?.116:.147,.278);
      if(beat===6&&part%2===1)drum('jingle60',.121,.19,.021);
      if(beat%2&&part!==7)drum('shaker',beat===3?.10:.082,-.247);
      if(beat===5&&part%2===0)drum('rim',.106,.19);
    }
  }
  release(){
    // Stops future scheduled notes too, even across a suspended context.
    if(!this.ctx)return;
    const at=this.ctx.currentTime+.083;
    for(const source of this.nodes){try{source.stop(at);}catch{}}
    this.nodes.clear();
    this.bus=null;
  }
}
