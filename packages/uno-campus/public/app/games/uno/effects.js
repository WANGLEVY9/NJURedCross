// 一次性事件特效。使用实际手牌、牌堆和座位坐标；所有粒子由浏览器合成后回收。
import {$,center,reduceMotion,limit} from './common.js';
const hues={r:'#ff7664',g:'#62efae',b:'#62c6ff',y:'#ffdc65'};
const prism=['#ff7370','#ffd752','#61edb3','#66c9ff'];

export class Effects {
 constructor(){
   this.layer=$('fx');
   this.live=new Set();this.generation=0;
 }
 clear(){
   this.generation++;
   for(const a of this.live)a.cancel();
   this.live.clear();this.layer.replaceChildren();$('ambience').replaceChildren();

 }
 animate(el,frames,duration,delay=0,easing='linear',remove=true){
   const a=el.animate(frames,{duration,delay,easing,fill:'both'});
   this.live.add(a);
   const clean=()=>{this.live.delete(a);if(remove)el.remove();};
   a.onfinish=()=>{clean();a.cancel();};a.oncancel=clean;
   return a;
 }
 node(type,point,tone,scale=1){
   const el=document.createElement('div');el.className='fx '+type;
   el.style.left=point.x+'px';el.style.top=point.y+'px';
   el.style.setProperty('--radius',point.w*scale+'px');el.style.setProperty('--shine',tone);
   this.layer.append(el);return el;
 }
 pulse(point,c,delay,scale=1){
   const wave=this.node('pulse',point,c,scale);
   this.animate(wave,[
     {transform:'translate(-50%,-50%) scale(.45,.34)',opacity:0},
     {transform:'translate(-50%,-50%) scale(1.1,.86)',opacity:.86,offset:.25},
     {transform:'translate(-50%,-50%) scale(2.35,1.84)',opacity:0}
   ],510,delay,'cubic-bezier(.14,.66,.4,1)');
 }
 glitter(point,c,delay,n,span=1){
   // Launch foil flecks outward. The projected position includes flight in Z,
   // exponential air drag, gravity and a single low restitution bounce.
   for(let i=0;i<n;i++){
     const a=i*2.399963+.26,r=point.w*(1.22+(i%7)*.144)*span;
     const vx=Math.cos(a)*r,vy=Math.sin(a)*r;
     const piece=this.node(i%4?'shard':'spark',point,Array.isArray(c)?c[i%c.length]:c);
     const frames=[],g=5.36,launch=1.38+.163*(i%4),land=2*launch/g;
     for(let k=0;k<=12;k++){
        const t=k/12,drag=(1-Math.exp(-1.96*t))/1.96;
        const dt=Math.max(0,t-land),h=t<land?launch*t-g*t*t*.5:Math.max(0,launch*.36*dt-g*dt*dt*.5);
        const travel=.168+1.44*drag-Math.max(0,dt)*.112;
        const x=vx*travel,y=vy*travel+point.w*(.225*t*t-h*.47);
        const scale=(.71+Math.min(.39,h))*Math.min(1,.45+6*t)*Math.min(1,(1-t)*2.4);
        const rot=i*29+drag*(i%2?645:-595);
        frames.push({transform:'perspective(580px) translate3d('+x+'px,'+y+'px,'+(h*point.w*.56)+
          'px) rotateZ('+rot+'deg) rotateX('+(rot*.81)+'deg) scale('+scale+')',
          opacity:Math.min(1,t*5.8,(1-t)*2.74),offset:t});
     }
     this.animate(piece,frames,456+(i%5)*42,delay+i%4*14);
   }
 }
 light(point,c,delay,scale=1){
   const glow=this.node('bounceLight',point,c,scale);
   $('ambience').appendChild(glow);
   this.animate(glow,[
      {transform:'translate(-50%,-50%) scale(.47)',opacity:0},
      {transform:'translate(-50%,-50%) scale(.96)',opacity:.69,offset:.23},
      {transform:'translate(-50%,-50%) scale(1.21)',opacity:0}
   ],490,delay);
 }
 shift(target,delay=300){
   if(!target)return;
   const o=target.querySelector('.enamel');
   if(!o)return;
   this.animate(o,[{filter:'brightness(1)'},{filter:'brightness(1.43)',offset:.42},
     {filter:'brightness(1)'}],409,delay,'ease-out',false);
 }
 celebrate(){
   if(reduceMotion()||document.hidden||!$('sheet').animate)return;
   const panel=$('panel'),hero=panel.querySelector('.laurel');
   if(!hero)return;
   const life=this.generation;
   const small=matchMedia('(max-width:600px), (max-height:480px)').matches;
   const n=small?14:29;
   const box=document.createElement('div');box.className='streamers';hero.appendChild(box);
   const w=hero.clientWidth,h=hero.clientHeight;
   for(let i=0;i<n;i++){
      const el=document.createElement('i');
      el.style.setProperty('--foil',prism[i%prism.length]);box.append(el);
      const frames=[],side=i%2?-1:1,offset=.06+.058*(i%8);
      for(let f=0;f<=15;f++){
         const t=f/15,u=1-Math.exp(-2.7*t),g=3.71*t*t-(2.16+(i%6)*.257)*t;
         const x=side*(offset*w*u-.46*w),y=h*(.32+g);
         frames.push({transform:'perspective(470px) translate3d('+x+'px,'+y+'px,'+h*.15*u+'px) rotateZ('+
           (i*51+310*u)+'deg) rotateY('+(t*417+i*32)+'deg)',opacity:Math.min(t*12,1,(1-t)*2.6)});
      }
      this.animate(el,frames,965+(i%4)*125,120+(i%5)*24);
   }
   setTimeout(()=>{if(life===this.generation)box.remove();},1700);
 }
 headline(point,title,tone,delay,scale=1){
   const el=this.node('impact',point,tone,scale);
   el.textContent=title;
   this.animate(el,[
     {transform:'translate(-50%,-35%) perspective(380px) rotateX(-44deg) rotateZ(-9deg) scale(.31)',opacity:0},
     {transform:'translate(-50%,-75%) perspective(380px) rotateX(6deg) rotateZ(-7deg) scale(1.18)',opacity:1,offset:.21},
     {transform:'translate(-50%,-69%) perspective(380px) rotateX(0deg) rotateZ(-6deg) scale(1)',opacity:1,offset:.46},
     {transform:'translate(-50%,-85%) rotateZ(-6deg) scale(.98)',opacity:.99,offset:.74},
     {transform:'translate(-50%,-126%) rotateZ(-4deg) scale(.84)',opacity:0}
   ],644,delay,'ease-out');
 }
 reverse(v){
   const s=v.direction;
   const p=center($('discard'));
   const disks=this.node('spin',p,'#9ac9ff',1.56);
   disks.innerHTML='<svg viewBox="0 0 120 120"><defs><linearGradient id="ice" x1="0" y1="0" x2=".9" y2=".4"><stop stop-color="#93ccff" stop-opacity="0"/><stop offset=".7" stop-color="#d7f5ff"/><stop offset="1" stop-color="white"/></linearGradient></defs>'+
     [0,180].map(a=>'<g transform="rotate('+a+' 60 60)"><path d="M13 62 A46 46 0 0 1 87 23" stroke="url(#ice)" stroke-width="6" fill="none" stroke-linecap="round"/><path d="M88 15 L94 31 L77 29" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g>').join('')+'</svg>';
   const spin=(angle,size)=>'translate(-50%,-50%) rotate('+(angle*s)+'deg) scale('+s*size+','+size+')';
   this.animate(disks,[{transform:spin(-123,.57),opacity:0},{transform:spin(-14,1),opacity:1,offset:.29},{transform:spin(148,1.24),opacity:.92,offset:.69},{transform:spin(220,1.44),opacity:0}],699,138,'ease-out');
 }
 show(e,v){
   this.clear();
   if(v.phase==='lobby')return;
   if(!e||document.hidden||reduceMotion()||!this.layer.animate){return;}
   const p=center($('discard')),eco=['adaptive','eco','flat'].includes($('app').dataset.graphics);
   const solid=$('app').dataset.marks==='solid';
   const c=hues[e.color]||'#ecedff',delay=solid?386:eco?135:320;
   const to=center(document.querySelector('#app [data-uno-seat="'+(e.target??(e.drawn?e.who:e.skip??e.next??e.who))+'"] .avatar'))||p;
   if(e.type==='play'){
     const next=document.querySelector('#app [data-uno-seat="'+e.next+'"]');
     this.shift(next,delay-77);
     if(e.kind!=='number'){
       this.light(p,e.kind==='reverse'?'#7dbdff':c,delay-49,1);
       if(solid&&p.w>75){
         this.animate($('callout'),[{opacity:1},{opacity:.35,offset:.25},{opacity:.35,offset:.63},{opacity:1}],
           715,260,'ease-out',false);
       }
     }
   }
   if(!solid&&e.kind==='reverse'&&!e.ended)this.reverse(v);
   if(e.type==='uno'){
     const seat=center(document.querySelector('#app [data-uno-seat="'+e.who+'"] .avatar'));
     const q=seat&&seat.w?{...seat,y:limit(seat.y,p.w*.75,$('app').clientHeight-p.w*.65),w:p.w}:p;
     this.headline(q,'UNO!', '#ff8e52',0,.72);this.glitter(q,prism,56,eco?4:13);return;
   }
   if(e.kind==='wild4'||e.kind==='wild'||e.kind==='draw2'){
     const rainbow=e.kind!=='draw2';
     if(!solid)this.pulse(p,c,delay+51,1.29);
     this.glitter(p,rainbow?prism:c,delay,eco?7:18,1.03);
     if(rainbow&&!solid){
       for(let i=0;i<4;i++){
         const orb=this.node('orbitStone',p,prism[i]);
         const f=(angle,s,d)=>'rotate('+(angle+i*90)+'deg) translateX('+(p.w*d)+'px) scale('+s+')';
         this.animate(orb,[{opacity:0,transform:f(-155,.22,.24)},{opacity:1,transform:f(-42,1,.85),offset:.4},
           {opacity:.98,transform:f(44,.84,.98),offset:.72},{opacity:0,transform:f(87,.12,.5)}],630,delay-46,'ease-out');
       }
     }
     if(!solid&&e.kind!=='wild')this.headline(p,e.kind==='wild4'?'+4':'+2','#fff',delay+55,1.08);
     if(!e.ended&&e.amount&&to.w>0)this.pulse(to,'#ff97a8',delay+260,1.12);
   }else if(e.kind==='skip'){
     if(!solid)this.headline(to.w?to:p,'⊘','#ff956c',delay,1.1);this.pulse(to.w?to:p,'#ff9869',delay);
   }else if(e.kind==='reverse'){this.glitter(p,'#bfddff',delay,eco?4:11);}
   else if(e.type==='play'){this.light(p,c,Math.max(0,delay-107),.79);if(!eco)this.glitter(p,c,delay-64,5,.62);}
   if(e.type==='challenge'){
     this.pulse(p,e.ok?'#75efbc':'#ff966c',8);
     this.headline(p,e.ok?'质疑成功':'质疑失败',e.ok?'#8cffc7':'#ffb582',12,.54);
   }
   if(e.drawn&&to.w>0&&e.drawn>1)this.headline(to,'+'+e.drawn,'#ffd2dc',395,.7);
   if(e.ended)this.glitter({...p,y:p.y+p.w*.2},prism,414,eco?10:32,1.88);
 }
}
