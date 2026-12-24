import { $,center,limit,reduceMotion } from './common.js';

// Lock to an axis once. An existing horizontal slide or long-press preview
// cannot become a play, even if the finger later passes over the discard pile.
export function dragIntent(dx,dy,scrollable=true){
  if(Math.hypot(dx,dy)<=10)return '';
  return dy<0&&-dy>Math.abs(dx)*(scrollable?1.14:.36)?'lift':'rest';
}
export function inPile(x,y,p){
  const u=(x-p.x)/Math.max(37,p.w*.81),v=(y-p.y)/Math.max(47,p.h*.73);
  return u**4+v**4<=1;
}
export class Pickup {
 constructor(table){
   this.table=table;
   const hand=table.hand;
   window.addEventListener('pointerdown',e=>{
      this.blocked=false;
      if(this.item){this.cancel();return;}
      this.returning?.();
      const button=e.target.closest?.('.uno-card--button.is-playable');
      if(!button||!hand.contains(button)||e.button!==0||!e.isPrimary||!table.v?.myTurn||
         !table.canLift?.()||button.classList.contains('receiving'))return;
      this.item={id:e.pointerId,card:button.dataset.card,button,x:e.clientX,y:e.clientY,t:e.timeStamp};
   },true);
   window.addEventListener('pointermove',e=>this.move(e),{capture:true,passive:true});
   window.addEventListener('pointerup',e=>{
     if(this.item?.id===e.pointerId)this.release(e);
   },true);
   for(const key of ['pointercancel','lostpointercapture'])window.addEventListener(key,e=>{
     if(key==='lostpointercapture'&&e.target!==this.item?.button)return;
     if(this.item?.id===e.pointerId)this.cancel();
   },true);
   const interrupt=()=>{this.cancel();this.returning?.();};
   for(const key of ['blur','resize','pagehide'])window.addEventListener(key,interrupt);
   document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt();});
   hand.addEventListener('scroll',interrupt,{passive:true});
   window.addEventListener('keydown',e=>{
     if(!this.active)return;
     if(e.key==='Escape'||e.key==='Tab'){
       this.cancel(true);
       if(e.key==='Tab')return;
     }
     if(e.key!=='Escape'&&!/^[1-9udpv]$/i.test(e.key))return;
     e.preventDefault();e.stopImmediatePropagation();
   },true);
   window.addEventListener('click',e=>{
     if(!this.blocked||!e.detail)return;
     this.blocked=false;e.preventDefault();e.stopImmediatePropagation();
   },true);
 }
 start(){
   const a=this.item;
   const app=$('app'),rect=app.getBoundingClientRect();
   a.left=rect.left;a.top=rect.top;
   a.base=this.table.position(a.card);
   a.goal=center($('discard'));
   a.hint=$('hint').textContent;
   a.flat=reduceMotion();
   a.colorless=!this.table.v.selfHand.find(c=>c.id===a.card)?.color;
   a.vx=0;a.vy=0;
   a.lastX=a.x;a.lastY=a.y;a.lastT=a.t;
   // Capture on the source button, including touch's implicit capture, so
   // pointer-up cannot activate a pile, room control or neighbouring card.
   try{a.button.setPointerCapture(a.id);}catch{this.item=null;return;}
   this.active=true;this.table.drop();
   a.button.classList.add('carried');
   this.table.hand.classList.add('lifting');
   const target=document.createElement('div'),ghost=document.createElement('div');
   target.className='dropTarget';ghost.className='carrying';
   ghost.setAttribute('aria-hidden','true');target.setAttribute('aria-hidden','true');
   const copy=a.button.querySelector('img').cloneNode(false);copy.alt='';
   ghost.appendChild(copy);a.ghost=ghost;a.target=target;
   ghost.style.width=a.base.w+'px';
   Object.assign(target.style,{left:a.goal.x+'px',top:a.goal.y+'px',width:(a.goal.w*1.25)+'px',height:(a.goal.h*1.17)+'px'});
   app.append(target,ghost);this.table.liftSound?.(false);
 }
 move(e){
   let a=this.item;
   if(!a||a.id!==e.pointerId)return;
   if(!e.buttons&&e.pointerType==='mouse'){this.cancel();return;}
   if(!this.active){
     const intent=dragIntent(e.clientX-a.x,e.clientY-a.y,this.table.hand.classList.contains('scroll'));
     if(!intent)return;
     if(intent!=='lift'){this.item=null;return;}
     if(!this.valid()){this.cancel();return;}
     this.start();if(!this.active)return;
   }
   const dt=limit((e.timeStamp-a.lastT)/1000,.005,.064),blend=1-Math.exp(-dt*24);
   a.vx+=blend*(limit((e.clientX-a.lastX)/dt,-1650,1650)-a.vx);
   a.vy+=blend*(limit((e.clientY-a.lastY)/dt,-1650,1650)-a.vy);
   a.lastX=e.clientX;a.lastY=e.clientY;a.lastT=e.timeStamp;
   this.wake();
 }
 wake(){
   if(!this.raf)this.raf=requestAnimationFrame(t=>{this.raf=0;this.frame(t);});
 }
 frame(now){
   const a=this.item;if(!a||!this.active)return;
   const dt=limit((now-(a.time||now-16))*.001,0,.034);
   a.time=now;
   const x=a.lastX-a.left,y=a.lastY-a.top;
   const inside=inPile(x,y,a.goal);
   if(a.ready!==inside){
     a.ready=inside;
     a.target.classList.toggle('ready',inside);
     $('hint').textContent=inside?(a.colorless?'松手选色':'松手出牌'):'拖到出牌堆';
   }
   // Small damped angular motion about the card's centre. The image and its
   // edge share one pose and uniform scale, including the final release frame.
   const decay=Math.exp(-Math.max(0,now-a.lastT)/71);
   const yaw=a.flat?0:limit(-a.vx*.00017*decay,-.19,.19);
   const pitch=a.flat?0:.082+limit(-a.vy*.00015*decay,-.10,.155);
   const spin=a.flat?0:limit(a.vx*.000116*decay,-.115,.115);
   const blend=1-Math.exp(-dt*24);
   const ease=(k,to)=>a[k]=(a[k]??0)+(to-(a[k]??0))*blend;
   const ry=ease('ry',yaw),rx=ease('rx',pitch),rz=ease('rz',spin);
   const pull=ease('pull',inside?.27:0);
   const drawX=a.base.x+a.lastX-a.x,drawY=a.base.y+a.lastY-a.y;
   const cx=drawX+(a.goal.x-drawX)*pull,cy=drawY+(a.goal.y-drawY)*pull;
   const scale=1+ease('rise',a.flat?0:.063);
   a.transform='translate3d('+cx+'px,'+cy+'px,0) translate(-50%,-50%) perspective(980px) rotateZ('+rz+'rad) rotateY('+ry+'rad) rotateX('+rx+'rad) scale('+scale+')';
   a.ghost.style.transform=a.transform;
   a.pose={x:cx,y:cy,w:a.base.w*scale,spin:-rz,pitch:.207-rx,yaw:.086-ry,held:true};
   if(!a.flat&&(decay>.015||Math.abs((inside?.27:0)-pull)>.001))this.wake();
 }
 valid(){
   const a=this.item;
   return !!(a&&a.button.isConnected&&this.table.canLift?.()&&this.table.v?.myTurn&&this.table.v.legal.includes(a.card));
 }
 release(e){
   if(!this.active){this.item=null;return;}
   const a=this.item;
   a.lastX=e.clientX;a.lastY=e.clientY;
   this.frame(performance.now());
   if(!a.ready||!this.valid()){this.cancel(true);return;}
   const pose=a.pose;
   this.cancel(false);
   this.table.place(a.card,pose);
 }
 cancel(animate=false){
   const a=this.item;this.item=null;
   cancelAnimationFrame(this.raf);this.raf=0;
   if(!a||!this.active)return;
   this.active=false;this.blocked=true;
   if(a.button.hasPointerCapture(a.id))a.button.releasePointerCapture(a.id);
   this.table.hand.classList.remove('lifting');a.target.remove();
   $('hint').textContent=a.hint;
   const done=()=>{a.button.classList.remove('carried');a.ghost.remove();};
   if(!animate||!a.transform||a.flat||!a.ghost.animate){done();return;}
   this.table.liftSound?.(true);
   const q=a.base;
   const end='translate3d('+q.x+'px,'+q.y+'px,0) translate(-50%,-50%) perspective(980px) rotateZ('+(-q.spin)+'rad) rotateY(0rad) rotateX(0rad) scale(1)';
   const glide=a.ghost.animate([{transform:a.transform},{transform:end}],{duration:210,easing:'cubic-bezier(.17,.72,.26,1)',fill:'forwards'});
   // A busy compositor may defer finish events. Do not keep a hidden source
   // or a detached card over the next interaction if that happens.
   let timer=0;
   const finish=()=>{
     if(this.returning!==finish)return;
     clearTimeout(timer);
     glide.onfinish=glide.oncancel=null;glide.cancel();done();
     this.returning=null;
   };
   this.returning=glide.onfinish=glide.oncancel=finish;
   timer=setTimeout(finish,248);
 }
}
