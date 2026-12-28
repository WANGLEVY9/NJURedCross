import {$,asset,portraitFile,fmt,limit,reduceMotion} from './common.js';
import {perform,changePose} from './campus.js';
import {rollDie,dieAt} from './dice.js';
import {DiceWorld} from './dice-model.js';
const text=(el,s)=>{if(el.textContent!==s)el.textContent=s;};
export class Opening{
 constructor(sound){
   this.sound=sound;this.box=$('ritual');this.surface=$('cubes');
   this.box.addEventListener('cancel',e=>{e.preventDefault();this.skip();});
   $('skipRoll').addEventListener('click',()=>this.skip());
   this.observer=new ResizeObserver(()=>this.size());
   this.surface.addEventListener('webglcontextlost',e=>{
     e.preventDefault();this.world=null;this.lite=true;this.surface.hidden=true;
     if(this.box.open)this.frame();
   });
   this.surface.addEventListener('webglcontextrestored',()=>{this.world=null;});
   document.addEventListener('visibilitychange',()=>{
      if(!this.box.open)return;
      if(document.hidden){cancelAnimationFrame(this.raf);this.raf=0;}
      else this.frame();
   });
 }
 size(){
   if(!this.box.open||this.lite)return;
   this.world.size(this.surface.getBoundingClientRect(),this.slots,this.slim);
   if(this.last)this.world.draw(this.last);
 }
 skip(){
   if(!this.box.open)return;
   if(!this.v.roomId){this.close(true);return;}
   // The room still waits for the last throw before the first move.
   this.fast=true;this.frame();
 }
 close(notify=false){
   cancelAnimationFrame(this.raf);this.raf=0;
   clearTimeout(this.timer);this.observer.disconnect();
   if(this.box.open)this.box.close();
   const cb=this.completed;this.completed=null;
   this.last=null;this.current=null;
   $('lanes').replaceChildren();
   if(notify&&cb)cb(!this.fast);
 }
 show(v,opening,offset,onDone){
   this.close();this.fast=false;this.v=v;this.o=opening;this.completed=onDone;
   this.nextSound=0;
   const names=v.seats.map((p,i)=>i===v.seat?'你':p.name);
   this.names=names;
   this.slim=['adaptive','eco'].includes($('app').dataset.graphics);
   this.lite=reduceMotion()||['flat','eco'].includes($('app').dataset.graphics);
   const lanes=$('lanes');lanes.dataset.count=v.seats.length;
   lanes.innerHTML=v.seats.map((seat,i)=>
      '<div class="well" data-uno-seat="'+i+'"><div class="slot"><div class="dotDie" hidden></div></div>'+
      '<div class="dieName"><img alt="" src="'+asset(portraitFile(seat,i))+'">'+
      '<strong>'+fmt(names[i])+'</strong></div><span class="points"></span></div>').join('');
   this.rows=[...lanes.children];this.slots=this.rows.map(el=>el.querySelector('.slot'));
   this.label=this.rows.map(el=>el.querySelector('.points'));
   this.ghosts=this.rows.map(el=>el.querySelector('.dotDie'));
   this.values=Array(v.seats.length).fill(0);
   this.silence=reduceMotion();this.fast=this.silence;
   $('rollRound').textContent='第 '+v.round+' 局';
   $('rollStatus').textContent='点数最高的人先出牌';
   $('skipRoll').hidden=this.fast;
   this.box.showModal();
   changePose($('referee'),3);if(!this.fast)void perform($('referee'),'flag');
   if(!this.lite&&!this.world){try{this.world=new DiceWorld(this.surface);}catch{this.lite=true;}}
   this.surface.hidden=this.lite;
   this.box.dataset.render=this.lite?'simple':'model';
   this.size();this.observer.observe($('tray'));
   this.start=performance.now()-Math.max(0,offset);
   this.frame();
 }
 init(run){
   this.current=run;this.flights=new Map();
   this.bangs=[];
   for(const t of run.throws){
     this.values[t.seat]=0;
     if(!this.fast){
       const path=rollDie(t.seed);
       this.flights.set(t.seat,path);
       if(path.value!==t.value){this.lite=true;this.surface.hidden=true;}
       for(const mark of path.marks)this.bangs.push({ms:mark.ms*run.pace+t.delay,seat:t.seat,speed:mark.speed});
     }
   }
   this.bangs.sort((a,b)=>a.ms-b.ms);
   this.nextSound=0;
   for(const [i,row] of this.rows.entries()){
      row.classList.toggle('waiting',!run.throws.some(t=>t.seat===i));
      row.classList.remove('leader');
   }
   this.hit=false;this.scored=false;
 }
 stamp(i,value){
   const el=this.ghosts[i],code=['','5','19','159','1379','13579','134679'][value]||'';
   el.hidden=false;
   if(el.dataset.code===code)return;
   el.dataset.code=code;el.replaceChildren();
   for(const digit of code){const pip=document.createElement('i');pip.style.gridArea=(1+Math.floor((Number(digit)-1)/3))+' / '+(1+(Number(digit)-1)%3);el.append(pip);}
 }
 frame(){
   if(!this.box.open||document.hidden)return;
   cancelAnimationFrame(this.raf);clearTimeout(this.timer);
   const elapsed=performance.now()-this.start;
   if(elapsed>=this.o.duration||this.fast&&!this.v.roomId&&elapsed>=620){this.close(true);return;}
   const run=this.fast?this.o.runs.at(-1):this.o.runs.filter(r=>r.at<=elapsed).at(-1)||this.o.runs[0];
   if(this.current!==run){
     for(const prev of this.o.runs){
       if(prev===run)break;
       for(const t of prev.throws)this.values[t.seat]=t.value;
     }
     this.init(run);
   }
   const ms=this.fast?run.travel:elapsed-run.at;
   const over=ms>=run.travel;
   if(this.fast){this.surface.hidden=true;$('skipRoll').hidden=true;}
   const poses=this.last?.slice()||this.rows.map(()=>null);
   for(const t of run.throws){
     const i=t.seat,age=(ms-t.delay)/run.pace;
     if(age>=t.time||over)this.values[i]=t.value;
     const flight=this.flights.get(i);
     if(flight&&age>=0)poses[i]=dieAt(flight,age);
     else poses[i]=null;
   }
   for(const [i,row] of this.rows.entries()){
     const value=this.values[i];
     if(this.fast||this.lite)this.stamp(i,value);
     text(this.label[i],value?value+' 点':'投掷中');
     row.classList.toggle('leader',over&&run.leaders.includes(i));
   }
   if(!this.lite&&!this.fast){this.last=poses;this.world.draw(poses);}
   if(!this.fast){
     while(this.nextSound<this.bangs.length&&this.bangs[this.nextSound].ms<=ms){
       const b=this.bangs[this.nextSound++];
       if(ms-b.ms<115)this.sound.die(b.speed,b.seat,this.rows.length);
     }
   }
   let label=run.at?'同点加掷 · 争夺先手':'点数最高的人先出牌';
   if(over){
     const winner=run.leaders[0],top=this.values[winner];
     if(!this.scored&&run.leaders.length===1)changePose($('referee'),13);
     label=run.leaders.length===1?this.names[winner]+'掷出 '+top+' 点，先出牌':'最高分同为 '+top+' 点，加掷一次';
     if(!this.scored&&!this.fast){this.sound.verdict(run.leaders.length===1);this.scored=true;}
   }
   text($('rollStatus'),label);
   if(over){
     let wait=this.fast?this.v.roomId?this.o.duration-elapsed:620-elapsed:run.duration-ms;
     this.timer=setTimeout(()=>this.frame(),Math.max(10,wait+2));
   }else this.raf=requestAnimationFrame(()=>this.frame());
 }
}
