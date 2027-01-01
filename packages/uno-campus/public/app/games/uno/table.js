import { Pickup } from './pickup.js';
import { poseNames,poseFile,gegeTurn } from './poses.js';
import { perform } from './campus.js';
import { $,asset,avatar,portraitFile,center,fmt,gem,icon,seatSpot,store,limit,reduceMotion } from './common.js';
import { HAND_SORTS,sortHand,describeCard,COLOR_LABELS,challengeCost } from '../../../../../shared/src/uno.js';
import { caption } from './gameplay.js';
import { bindHandGestures,revealDraw,turnPrompt } from './hand-interaction.js';
import { transfers } from './dealing.js';
import { Scene } from './scene.js';
import { Effects } from './effects.js';
const label=c=>COLOR_LABELS[c]||'';
const short=s=>[...String(s||'')].length>5?[...s].slice(0,4).join('')+'…':s;
const disable=(b,on)=>{b.disabled=!on;};
function text(node,s){if(node.textContent!==s)node.textContent=s;}
function cardSrc(el,src){if(el.dataset.asset!==src){el.src=asset(src);el.dataset.asset=src;}}
export function modeLabel(v,preset){
 if(v.roomId)return '好友房 '+v.roomId;
 return ({special:'体验局',choice:'变色与禁止',transfer:'变色转罚',red:'质疑练习',blue:'质疑练习',many:'长手牌',finish:'残局练习'})[preset]||'人机局';
}
function who(v,i){return i===v.seat?'你':short(v.seats[i]?.name);}
export class Table {
 constructor(){
   this.hand=$('hand');this.scene=new Scene();this.effects=new Effects();
   this.sort=store('sort')||'default';this.scene.quality=store('quality')||'auto';
   document.documentElement.dataset.motion=store('motion')||'auto';
   cardSrc($('deckBack'),'back.webp');
   this.unbind=bindHandGestures($('app'),src=>{
     if(src){this.pickup?.cancel();$('peek').firstElementChild.src=src;}
     $('peek').hidden=!src;
   });
   const reset=()=>{
     this.hand.querySelectorAll('.touching').forEach(el=>el.classList.remove('touching'));
   };
   window.addEventListener('pointerup',reset,true);window.addEventListener('pointercancel',reset,true);
   this.hand.addEventListener('pointerdown',ev=>{
     const el=ev.target.closest('button');if(!el||!ev.isPrimary)return;
     el.classList.add('touching');
   });
   const drop=()=>{
     this.raised?.classList.remove('raised');this.raised=null;
     cancelAnimationFrame(this.raf);this.raf=0;
   };
   this.pickup=new Pickup(this);
   // Horizontal touch scrolling remains native. With a mouse the same
   // rail accepts a wheel or a drag. The hand gesture guard swallows the
   // release click once a drag has passed its movement threshold.
   let pan=null;
   const endPan=()=>{
     if(!pan)return;
     this.hand.classList.remove('is-panning');
     if(this.hand.hasPointerCapture(pan.id))this.hand.releasePointerCapture(pan.id);
     pan=null;
   };
   this.hand.addEventListener('wheel',ev=>{
     if(ev.ctrlKey||ev.shiftKey||!ev.deltaY||Math.abs(ev.deltaX)>Math.abs(ev.deltaY)||
        this.hand.scrollWidth-this.hand.clientWidth<2)return;
     ev.preventDefault();drop();
     this.hand.scrollLeft+=ev.deltaY*(ev.deltaMode===1?20:ev.deltaMode===2?this.hand.clientWidth:1);
   },{passive:false});
   this.hand.addEventListener('pointerdown',ev=>{
     if(ev.pointerType==='mouse'&&ev.button===0&&this.hand.scrollWidth>this.hand.clientWidth+1)
       pan={id:ev.pointerId,x:ev.clientX,at:this.hand.scrollLeft};
   });
   window.addEventListener('pointermove',ev=>{
     if(!pan||pan.id!==ev.pointerId)return;
     if(this.pickup.active){pan=null;return;}
     if(!ev.buttons)return endPan();
     const dx=ev.clientX-pan.x;
     if(!pan.active&&Math.abs(dx)<=10)return;
     if(!pan.active){
       this.hand.setPointerCapture(ev.pointerId);
       this.hand.classList.add('is-panning');drop();reset();pan.active=true;
     }
     this.hand.scrollLeft=pan.at-dx;
   },{capture:true,passive:true});
   for(const event of ['pointerup','pointercancel','blur','pagehide'])
     window.addEventListener(event,endPan);
   const point=ev=>{
     if(this.pickup.active||pan?.active||ev.pointerType!=='mouse')return;
     // Reflow can generate pointerover without the user moving the mouse.
     // Never lift the next card simply because it slid under a stationary pointer.
     const blocked=this.blockHover;
     if(blocked&&Math.hypot(blocked.x-ev.clientX,blocked.y-ev.clientY)<2)return;
     this.blockHover=null;
     const el=ev.target.closest('.uno-card--button');
     if(!el)return;
     this.mouse={clientX:ev.clientX,clientY:ev.clientY};
     if(el!==this.raised){
       drop();this.raised=el;el.classList.add('raised');
       this.tilt(this.mouse,el);return;
     }
     if(!this.raf)this.raf=requestAnimationFrame(()=>{
       this.raf=0;if(this.raised===el)this.tilt(this.mouse,el);
     });
   };
   // Removing a full-screen menu can synthesize pointerover on a stationary
   // mouse. Only deliberate movement should lift the card underneath it.
   this.hand.addEventListener('pointermove',point,{passive:true});
   this.hand.addEventListener('pointerout',ev=>{
     if(this.raised&&!this.raised.contains(ev.relatedTarget))drop();
   });
   this.hand.addEventListener('pointerleave',drop);
   window.addEventListener('blur',()=>{reset();drop();});
   document.addEventListener('visibilitychange',()=>{if(document.hidden){reset();drop();}});
   this.drop=drop;
   this.hand.addEventListener('scroll',()=>this.scrollMark(),{passive:true});
   this.watcher=new ResizeObserver(()=>{
     cancelAnimationFrame(this.resizing);this.resizing=requestAnimationFrame(()=>this.resize());
   });
   this.watcher.observe($('app'));this.watcher.observe($('shelf'));
   for(const media of ['(max-aspect-ratio: 1/1)','(orientation: landscape) and (max-height:470px)'])
     matchMedia(media).addEventListener('change',()=>this.resize());
 }
 tilt(e,el){
   if(reduceMotion())return;
   const o=el.getBoundingClientRect(),s=el.querySelector('.card-body').style;
   const x=limit((e.clientX-o.left)/o.width,0,1),y=limit((e.clientY-o.top)/o.height,0,1);
   // Move the far and near edges around the same centre. The texture always
   // shares the same projective transform and aspect ratio as its paper.
   s.setProperty('--rx',(9-14*y).toFixed(2)+'deg');s.setProperty('--ry',(7.6-15.2*x).toFixed(2)+'deg');
   s.setProperty('--u',(x*90)+'%');s.setProperty('--v',(y*88)+'%');
 }
 card(id){return this.hand.querySelector('[data-card="'+id+'"]');}
 position(id){
   const el=this.card(id);if(!el)return null;
   const box=center(el.querySelector('.card-body'));
   const surface=el.querySelector('.card-body');
   const cardPose=new DOMMatrixReadOnly(getComputedStyle(surface).transform);
   const cradle=getComputedStyle(surface.parentElement).transform;
   const mat=cradle==='none'?cardPose:new DOMMatrixReadOnly(cradle).multiply(cardPose);
   const scale=Math.hypot(mat.m11,mat.m12,mat.m13);
   // CSS has a downward Y axis. Match the pose at release to the GL camera.
   box.spin=-Math.atan2(mat.m12,mat.m11);
   box.pitch=.207-Math.atan2(mat.m23,mat.m33);
   box.yaw=.086+Math.asin(limit(mat.m13/scale,-1,1));
   box.w*=scale;
   return box;
 }
 choose(id){
   for(const el of this.hand.children)el.classList.toggle('is-chosen',el.dataset.card===id);
 }
 scrollMark(){
   const el=this.hand,bar=$('scrollbar');
   bar.hidden=el.scrollWidth-el.clientWidth<2;
   const left=el.scrollLeft>2,right=el.scrollLeft+el.clientWidth<el.scrollWidth-2;
   el.classList.toggle('moreLeft',left);el.classList.toggle('moreRight',right);
   if(bar.hidden)return;
   const knob=bar.firstElementChild;
   knob.style.width=(el.clientWidth/el.scrollWidth*100)+'%';
   knob.style.transform='translateX('+(100*el.scrollLeft/el.clientWidth)+'%)';
 }
 fit(){
   if(!this.hand.children.length){this.scrollMark();return;}
   const shelf=$('shelf'),h=shelf.clientHeight,w=shelf.clientWidth,n=this.hand.children.length;
   if(!w||!h)return;
   const low=this.short,compact=low||this.tall;
   const pad=low?12:this.tall?Math.min(17,w*.034):Math.min(38,w*.034);
   const gap=low?4:compact?Math.max(2,Math.min(5,w*.008)):Math.min(9,w*.009);
   const available=(w-2*pad-gap*(n-1))/n;
   const cap=Math.max(39,h*(low?.54:this.tall?.521:.457));
   const natural=low?42:this.tall?Math.min(64,Math.max(44,w/8.8)):Math.min(96,Math.max(58,w/10.3));
   // The standard 7-card hand fits as a complete fan even in split view.
   // Long hands use a scroll rail instead of shrinking their hit targets.
   const floor=n<=7?Math.min(natural,Math.max(38,available)):natural;
   const width=Math.floor(Math.min(cap,Math.max(floor,available)));
   const scroll=(width+gap)*n-gap+2*pad>w+1;
   const envelope=scroll||low||w<420?0:this.tall?.44:1;
   const bend=envelope*width*.102;
   const rise=low?Math.min(6,h*.062):this.tall?Math.min(10,h*.069):Math.min(24,h*.078);
   const base=low?h*.104:this.tall?h*.123:h*.113;
   const hover=Math.max(rise,Math.min((h*(low?1.028:this.tall?1.08:1.12)-base-width*1.64),width*.30));
   const style=this.hand.style;
   for(const [key,val] of Object.entries({'--card-w':width,'--gap':gap,'--hand-pad':pad,'--base':base,'--raise':rise,'--hover-up':hover}))
     style.setProperty(key,val+'px');
   this.hand.classList.toggle('scroll',scroll);
   [...this.hand.children].forEach((el,i)=>{
     const k=n<=1?0:i/(n-1)*2-1;
     const angle=envelope*k*Math.min(n*.91,6.5);
     el.dataset.angle=String(angle);
     el.style.setProperty('--fan',angle+'deg');el.style.setProperty('--fall',k*k*bend+'px');
   });
   this.scrollMark();
   if(this.v.drewCard)revealDraw($('app'));
 }
 resize(){
   this.pickup.cancel();
   if(!this.v||this.v.phase==='lobby')return;
   this.dimensions();this.fit();this.readout(this.v);this.effects.show(null,this.v);
   void this.scene.show(this.v,null);
 }
 dimensions(){
   this.tall=matchMedia('(max-aspect-ratio:1/1), (max-width:640px) and (min-height:540px)').matches;
   this.short=matchMedia('(orientation:landscape) and (max-height:470px)').matches;
 }
 sortNext(){
   this.drop();this.sort=HAND_SORTS[(HAND_SORTS.findIndex(s=>s.key===this.sort)+1)%HAND_SORTS.length].key;
   store('sort',this.sort);this.hand.scrollLeft=0;this.renderHand(this.v,true);return HAND_SORTS.find(t=>t.key===this.sort).label;
 }
 renderHand(v,animate=false){
   if(animate&&this.mouse){
     this.blockHover={x:this.mouse.clientX,y:this.mouse.clientY};
     this.drop();
   }
   const cards=sortHand(v.selfHand,this.sort);
   const current=new Map([...this.hand.children].map(el=>[el.dataset.card,el]));
   const before=animate&&current.size<=11&&!reduceMotion()?new Map([...current].map(([k,el])=>[k,el.getBoundingClientRect().x])):null;

   for(const [i,card] of cards.entries()){
     let el=current.get(card.id);const legal=v.myTurn&&v.legal.includes(card.id);
     if(!el){
       el=document.createElement('button');el.type='button';
       el.className='uno-card--button';el.dataset.card=card.id;el.dataset.action='play';
       el.innerHTML='<span class="shade"></span><span class="cradle"><span class="card-body"><img alt="" draggable="false" class="uno-card__img"></span></span>';
     }
     const img=el.querySelector('img');cardSrc(img,card.image);
     el.classList.toggle('is-playable',legal);el.classList.toggle('not-allowed',!legal);
     el.classList.toggle('is-drawn',card.id===v.drewCard);
     el.setAttribute('aria-disabled',String(!legal));
     el.setAttribute('aria-label',describeCard(card)+(legal?'，可出':'，暂不可出')+(card.id===v.drewCard?'，刚摸到':''));
     if(el!==this.hand.children[i]){this.hand.insertBefore(el,this.hand.children[i]||null);}
     current.delete(card.id);
   }
   for(const el of current.values()){if(el===this.raised)this.drop();el.remove();}
   const by=HAND_SORTS.find(t=>t.key===this.sort)?.label||'原序';
   text($('sort').querySelector('span'),this.sort==='default'?'排序':by+'排序');
   $('sort').setAttribute('aria-label','手牌排序，当前'+by+'，点按切换');
   this.fit();
   if(before){
     const frames=[...this.hand.children].map(el=>[el,(before.get(el.dataset.card)??el.getBoundingClientRect().x)-el.getBoundingClientRect().x]);
     for(const [el,delta]of frames)if(Math.abs(delta)>2)el.animate([{transform:'translateX('+delta+'px)'},{transform:'translateX(0)'}],
       {duration:242,easing:'cubic-bezier(.16,.71,.21,1)'});
   }
 }
 seats(v){
   if(v.phase==='lobby')return;
   const mine=v.seats[v.seat];const me=$('me');
   me.dataset.unoSeat=String(v.seat);me.classList.toggle('active-turn',v.myTurn);
   me.classList.toggle('mascot',!!mine.portrait);
   cardSrc($('portrait'),portraitFile(mine,v.seat));text($('count'),mine.finished?'已出完':mine.handCount+' 张');
   const foes=$('foes');
   const targets=new Set();
   v.seats.forEach((seat,i)=>{
     if(i===v.seat)return;
     let el=foes.querySelector('[data-uno-seat="'+i+'"]');
     if(!el){
       el=document.createElement('div');el.dataset.unoSeat=String(i);
       el.innerHTML='<div class="avatar"><span class="enamel"></span><img alt=""><span class="talk"></span></div><div class="details"><strong></strong><span></span></div><div class="fan" aria-hidden="true"></div>';
       cardSrc(el.querySelector('img'),avatar[i]);foes.append(el);
     }
     const mascot=seat.kind==='ai'&&['格格','红格格'].includes(seat.name);
     const photo=el.querySelector('.avatar > img');
     if(mascot){
       const n=gegeTurn(v,i);
       const name=poseFile(n);
       if(photo.dataset.asset!==name){
         photo.ticket=(photo.ticket||0)+1;
         cardSrc(photo,name);
         photo.alt=poseNames[n];
         if(v.event?.who===i&&v.event?.kind==='wild4')void perform(photo,'wand');
       }
     }else{photo.alt='';cardSrc(photo,portraitFile(seat,i));}
     targets.add(el);
     const pos=seatSpot(i,v);
     const tags=['player','foe',pos,mascot||seat.portrait?'mascot':'', v.turn===i&&v.phase==='playing'?'active-turn':'',seat.finished?'out':'',
       !seat.connected?'offline':'',el.classList.contains('uno-speaking')?'uno-speaking':''].filter(Boolean).join(' ');
     if(el.className!==tags)el.className=tags;
     const sub=seat.finished?'已出完':seat.auto?'托管 · '+seat.handCount:!seat.connected?'掉线 · '+seat.handCount:
        seat.handCount===1&&seat.saidUno?'UNO · 1 张':seat.handCount+' 张';
     text(el.querySelector('strong'),seat.name);text(el.querySelector('.details>span'),sub);
     el.setAttribute('aria-label',seat.name+'，'+sub+(v.turn===i?'，当前出牌':''));
     const fan=el.querySelector('.fan'),n=Math.min(5,seat.handCount);
     if(fan.childElementCount!==n){
       fan.replaceChildren();
       for(let k=0;k<n;k++){
         const img=new Image();img.alt='';img.src=asset('back.webp');
         const d=k-(n-1)/2;img.style.transform='translateX('+(d*28)+'%) rotate('+(d*7.2)+'deg)';
         fan.append(img);
       }
     }
   });
   for(const el of [...foes.children])if(!targets.has(el))el.remove();
 }


 readout(v){
   const e=v.event,mine=v.myTurn,me=v.seats[v.seat],end=v.phase==='over';
   const N=v.legal.length,amt=v.pendingDraw,base=label(v.challengeBaseColor);
   const current=who(v,v.turn),lead=mine?'轮到你':current+'出牌';
   const t=describeCard(v.top);let title='',head='',line='';

   if(end){title='本局结束';head='第 '+v.round+' 局';line=who(v,v.winner)+'获胜';}
   else if(e?.type==='challenge'){
     head=e.ok?'质疑成功':'质疑失败';title='+'+e.drawn;line=who(v,e.target)+'罚抽';
   }else if(amt){
     title='+'+amt;head=e?.type==='play'?who(v,e.who)+'打出'+(e.kind==='wild'?'变色':''):current+'接罚';
     line=this.tall?'':'待抽 '+amt+' 张';
   }else if(e?.drawn&&e.type==='play'){head=who(v,e.who)+'忘喊';title='UNO';line='罚抽 '+e.drawn+' 张';}
   else if(e?.type==='uno'){head=who(v,e.who)+'喊了';title='UNO!';line='还剩两张';}
   else if(e?.type==='draw'){head=who(v,e.who)+(e.penalty?'罚抽':'摸牌');title=e.drawn+' 张';line=lead;}
   else if(e?.type==='pass'){head=who(v,e.who)+'过牌';title='过';line=lead;}
   else if(e?.kind==='reverse'){head=who(v,e.who)+'打出';title='反转';line=e.again?'再出一次':v.direction>0?'顺时针':'逆时针';}
   else if(e?.kind==='skip'){head=who(v,e.who)+'打出';title='禁止';line='跳过'+who(v,e.skip);}
   else if(e?.kind==='wild'){head=who(v,e.who)+'打出';title='变色';line='指定'+label(v.currentColor)+'色';}
   else{head=e?who(v,e.who)+'打出':'起始牌';title=t;line=mine?(this.tall||this.short?(N?N+' 张可出':'请摸一张'):''):this.tall?'':lead;}
   $('verb').classList.toggle('big',/^(\+\d+|\d+|UNO!?)$/.test(title));
   text($('origin'),head);text($('verb'),title);$('callout').dataset.tone=v.currentColor;text($('effect'),line);
   const dir=v.direction===1?'顺时针':'逆时针';
   text($('dir').lastElementChild,dir);$('dir').classList.toggle('back',v.direction===-1);
   $('dir').setAttribute('aria-label',dir);
   const chip=$('colorChip');chip.classList.toggle('wide',!!base);
   chip.innerHTML=(base?gem(v.challengeBaseColor)+(this.short?'原':'出牌前 ')+base+icon('arrow'):'')+
      gem(v.currentColor)+(this.short?(base?'现':''):'当前 ')+label(v.currentColor)+(this.short&&base?'':'色');
   chip.setAttribute('aria-label',(base?'出牌前'+base+'色，':'')+'当前'+label(v.currentColor)+'色，'+dir);
   text($('deckCount'),(this.short||this.tall?'余 ':'摸牌堆 · ')+v.drawPileCount);
   text($('amount'),amt&&this.tall?'待抽 '+amt+' 张':'');
   let detail='';
   if(!end&&mine){
     if(amt){
       const kinds=v.selfHand.filter(c=>v.legal.includes(c.id)).map(c=>c.kind);
       const parts=[kinds.includes('draw2')?'叠 +2':'',kinds.includes('wild4')?'叠 +4':'',kinds.includes('wild')?'变色转罚':''].filter(Boolean);
       detail=parts.join(' · ')||(v.canChallenge?'质疑看原来的'+base+'色':'抽 '+amt+' 张并跳过');
       if(v.canCallUno&&N)detail='出牌前先喊 UNO';
     }else if(v.drewCard)detail='可出新牌，也可过牌';
     else if(v.canCallUno&&N)detail='出牌前先喊 UNO';
     else if(v.selfSaidUno&&me.handCount===2)detail='已喊 UNO，请出牌';
     else if(!N)detail='无牌可出，请摸牌';
     else detail=(this.tall||this.short)&&(!e||e.kind==='number')?'点选亮起的牌':N+' 张可出';
   }else if(me.finished)detail='已出完，等待结算';
   else if(!end)detail=e?.type==='challenge'?(e.ok?'质疑成功':'质疑失败')+' · '+who(v,e.target)+'抽 '+e.drawn+' 张':amt?'待抽 '+amt+' 张':this.short||this.tall?'':dir;
   let turn=end?who(v,v.winner)+'获胜':mine?'轮到你':me.finished?'观战中':current+'的回合';
   if((this.tall||this.short)&&!end)turn+=' · '+me.handCount+' 张';
   text($('turn'),turn);text($('hint'),detail);
   $('prompt').setAttribute('aria-label',turn+'，'+(mine?turnPrompt(v):detail));
   $('challenge').hidden=!v.canChallenge||end;$('uno').hidden=!v.canCallUno||end;
   const count=1+Number(!$('challenge').hidden)+Number(!$('uno').hidden);
   $('actions').classList.toggle('multi',count>1);$('actions').classList.toggle('three',count===3);
   text($('challenge').querySelector('span'),count===3&&this.short?'质疑':'质疑 +4');text($('uno').querySelector('span'),count===3&&this.short?'UNO!':'喊 UNO');
   const move=$('mainMove'),drawName=amt?'抽 '+amt+' 张':'摸一张';
   move.dataset.action=end?'results':v.drewCard?'pass':'draw';
   const main=end?'查看结算':v.drewCard?'过牌':mine?drawName:me.finished?'观战中':'等待出牌';
   const glyph=end?'trophy':v.drewCard?'pass':mine?'deck':'';
   if(move.dataset.glyph!==glyph||move.textContent!==main){
     move.innerHTML=(glyph?icon(glyph):'')+'<span>'+main+'</span>';move.dataset.glyph=glyph;
   }
   move.setAttribute('aria-label',main);
   disable(move,mine||end);
   const foot=end?'':v.canChallenge?'质疑看原'+base+'色，失败抽 '+challengeCost(v)+' 张':v.canCallUno?'忘喊将罚抽 2 张':
     !mine?'':v.drewCard?'已摸到可出牌':amt?(N?'可用亮牌接罚':'请按提示抽牌'):this.hand.scrollWidth>this.hand.clientWidth+1?'左右滑动看手牌':
       this.presets==='special'&&v.seq===0?('试试反转或 +4'):'长按看大图';
   text($('footnote'),foot);
   $('deck').setAttribute('aria-disabled',String(!mine||!!v.drewCard));
   $('deck').setAttribute('aria-label',drawName+'，牌堆剩 '+v.drawPileCount+' 张');
   $('discard').setAttribute('aria-label','桌面牌 '+t+'，点击查看');
   $('dir').title=dir;
   if(this.short&&!base)chip.innerHTML+=' <span class="smallDir">'+dir+'</span>';
 }
 dealOpen(v,sound){
   if(!v||v.phase!=='playing'||document.hidden||reduceMotion())return;
   this.drop();
   if(['flat','eco'].includes($('app').dataset.graphics)){
     [...this.hand.children].forEach((el,i)=>el.animate([
        {opacity:0,transform:'translateY(-10%) rotate(-4deg)'},{opacity:1,transform:'none'}
     ],{duration:180,delay:i*26,fill:'backwards',easing:'ease-out'}));
     return;
   }
   const onSound=i=>sound.foley.deal(i);
   const plan=transfers(v,null,this.scene,true);
   void this.scene.show(v,{type:'opening',who:v.seat,onSound},null,plan);
 }
 render(v,preset,animate=false,origin=null){
   this.pickup.cancel();
   const old=this.v;
   this.v=v;this.presets=preset;this.dimensions();
   $('app').dataset.phase=v.phase;
   $('social').hidden=!!v.roomId;$('mic').hidden=!v.roomId;
   text($('mode'),modeLabel(v,preset)+(v.phase==='lobby'?'':(this.short&&v.roomId?'':' · 第 '+v.round+' 局')));
   $('record').querySelector('span').textContent=v.roomId?'聊天与记录':'牌局记录';
   const e=animate?v.event:null;
   if(v.phase==='lobby'){
     this.effects.clear();void this.scene.show(null);return;
   }
   if(!old||old.roomId!==v.roomId||old.round!==v.round||v.seq===0)this.hand.scrollLeft=0;
   cardSrc($('topCard'),v.top.image);
   $('priorCard').hidden=!v.secondTop;if(v.secondTop)cardSrc($('priorCard'),v.secondTop.image);
   this.seats(v);
   this.renderHand(v,!!e&&(e.type==='play'&&e.who===v.seat||!!e.drawn&&(e.target??e.who)===v.seat));
   this.readout(v);
   this.effects.show(e,v);
   void this.scene.show(v,e,origin,e?.drawn?transfers(v,old,this.scene):[]);
   if(e&&['flat','eco'].includes($('app').dataset.graphics)&&!reduceMotion()&&e.type==='play'){
     const card=$('topCard'),d=center($('discard')),from=origin||this.scene.seat(e.who);
     const x=from.x-d.x,y=from.y-d.y;
     card.animate([{transform:'translate('+x+'px,'+y+'px) rotate(-12deg) scale(.7)'},
       {transform:'translate('+(x*.5)+'px,'+(y*.45-12)+'px) rotate(11deg) scale(1.04)',offset:.42},
       {transform:'rotate(5deg)'}],{duration:285,easing:'ease-out'});
   }
   $('announced').textContent=[caption(e,v),describeCard(v.top),'当前'+label(v.currentColor)+'色',v.direction===1?'顺时针':'逆时针'].filter(Boolean).join('，');
 }
}
