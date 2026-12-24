import { $,center,limit } from './common.js';

// A transfer always ends at the corresponding card, or the active edge of
// a scrolled hand. Other seats never require the face of a concealed card.
export function transfers(v,old,scene,first=false){
 const own=v.seat,e=v.event,app=$('app');
 const compact=scene.slim||app.clientWidth<=900||app.clientHeight<520;
 const gap=first?780/(v.seats.length*7):62;
 const result=[],rail=$('hand').getBoundingClientRect(),parent=app.getBoundingClientRect();
 const had=new Set((old?.selfHand||[]).map(c=>c.id));
 const target=e?.target??e?.who,count=e?.drawn||0;
 if(!first&&!count)return result;
 const hand=first?v.selfHand:v.selfHand.filter(c=>!had.has(c.id));
 const aim=(seat,slot,n)=>{
    const me=seat===own;
    const fan=app.querySelector('[data-uno-seat="'+seat+'"] .fan');
    let el=null,end,face=null,spin=0;
    if(me&&hand[slot]){
       const c=hand[slot];
       el=$('hand').querySelector('[data-card="'+c.id+'"]');
       if(!el)return;
       end=center(el.querySelector('.card-body'));
       const edge=limit(end.x,rail.left-parent.left+end.w*.22,rail.right-parent.left-end.w*.22);
       if(Math.abs(end.x-edge)>end.w*.33){end.x=edge;el=null;}
       else{face=c.image;spin=-(parseFloat(el.dataset.angle)||0)*Math.PI/180;}
    }else if(!me&&fan?.offsetWidth&&fan.children.length){
       const i=first?Math.min(slot,fan.children.length-1):Math.max(0,fan.children.length-n+slot);
       el=fan.children[Math.min(i,fan.children.length-1)];
       end=center(el);spin=-(i-(fan.children.length-1)/2)*.126;
       if(!first||slot>=fan.children.length)el=null;
    }else{
       end=scene.seat(seat);end.w=Math.max(14,Math.min(end.w*.38,$('deck').clientWidth*.52));
    }
    end.spin=spin;
    if(!Number.isFinite(end.x)||!end.w)return;
    const offset=(seat-own+v.seats.length)%v.seats.length;
    const delay=first?gap*(slot*v.seats.length+offset):slot*gap+(e?.type==='play'?396:0);
    result.push({el,end,face,seat,delay,duration:first?compact?246:280:342,slot,me,first});
 };
 if(first){
   for(let i=0;i<7;i++){
     for(let n=0;n<v.seats.length;n++){
       const seat=(own+n)%v.seats.length;
       if(compact&&n>0&&i>=(app.querySelector('[data-uno-seat="'+seat+'"] .fan')?.offsetWidth?5:0)&&i%3!==0)continue;
       aim(seat,i,7);
     }
   }
 }else{
    const n=Math.min(count,scene.slim?4:7);
    for(let i=0;i<n;i++)aim(target,i,n);
 }
 return result;
}
// Hold a destination while its matching solid piece is in the air. Cancel
// on input, replacement, resize or context loss, never based on an old timer.
export function maskTransfers(batch){
 for(const track of batch)if(track.el)track.el.classList.add('receiving');
}
export function releaseTransfer(track){
 if(track.el)track.el.classList.remove('receiving');
 track.done=true;
}
export function transferPose(lid,track,t){
 const end=track.end;
 const ease=1-(1-t)**1.72;
 const rise=4*t*(1-t);
 const h=lid.w,face=!!track.face;
 const turn=limit((t-.11)/.72,0,1),flip=turn*turn*(3-2*turn);
 // Keep the flight arc in Z. A small sideways drift comes from the release
 // direction. At t=1 the footprint matches the receiver instead of imploding.
 return {
   name:track.face||'back.webp',
   x:lid.x+(end.x-lid.x)*ease+(end.x>lid.x?-1:1)*h*.097*rise,
   y:lid.y+(end.y-lid.y)*ease-h*(track.slot%2?.06:.13)*rise,
   z:lid.z*(1-t)+rise*h*(face?.99:.67)+t*1.2,
   spin:lid.spin+(end.spin-lid.spin)*ease+((track.slot%3)-1)*.29*rise,
   yaw:face?Math.PI*(1-flip)+.086*flip:.165*rise,
   pitch:.02+.27*rise+.181*ease,
   w:lid.w+(end.w-lid.w)*ease,glint:t*.91
 };
}
