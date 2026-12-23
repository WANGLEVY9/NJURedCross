/*
 * A 20 mm rounded die in a separate felt-lined well for each seat.
 * World units: edge lengths, seconds, unit mass, Z up. Each rounded cube is
 * the convex hull of eight corner spheres. We solve normal and Coulomb
 * friction impulses at the supporting points, including angular momentum.
 * Playback reads the same trajectory on desktop and phone. No forced face.
 */
const STEP=1/360, DT_MS=1000*STEP;
const GRAVITY=9.81/.020, INVERSE_INERTIA=6.24;
const R=.127, D=.5-R;
const walls=[[0,0,1,0],[1,0,0,1.14],[-1,0,0,1.14],[0,1,0,1.22],[0,-1,0,1.22]];
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
const length=(x,y,z)=>Math.sqrt(x*x+y*y+z*z);
const clampSeed=x=>(x>>>0)||0x7b19bd75;
function randomSource(seed){
 let s=clampSeed(seed);
 return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296;};
}
function randomRotation(random){
 // Uniform on a 4-ball, then normalized to the unit quaternion sphere.
 for(;;){
   const v=Array.from({length:4},()=>random()*2-1);
   const r=Math.sqrt(v.reduce((a,b)=>a+b*b,0));
   if(r<.01||r>1)continue;
   return v.map(n=>n/r);
 }
}
// Column-major local-to-world orientation. The renderer uses these same axes.
export function dieAxes(q){
 const [x,y,z,w]=q;
 return [
  1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w),
  2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w),
  2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)
 ];
}
export function upperFace(q){
 const m=dieAxes(q);
 const normals=[m[8],m[5],m[2],-m[2],-m[5],-m[8]];
 const level=Math.max(...normals);
 return {value:normals.indexOf(level)+1,level};
}
function rotate(s){
 const [x,y,z,w]=s.q,dt=STEP*.5;
 const a=x+dt*(s.wx*w+s.wy*z-s.wz*y);
 const b=y+dt*(s.wy*w+s.wz*x-s.wx*z);
 const c=z+dt*(s.wz*w+s.wx*y-s.wy*x);
 const d=w-dt*(s.wx*x+s.wy*y+s.wz*z);
 const n=1/Math.sqrt(a*a+b*b+c*c+d*d);
 s.q=[a*n,b*n,c*n,d*n];
}
function kick(s,j,x,y,z){
 s.vx+=x;s.vy+=y;s.vz+=z;
 s.wx+=(j.y*z-j.z*y)*INVERSE_INERTIA;
 s.wy+=(j.z*x-j.x*z)*INVERSE_INERTIA;
 s.wz+=(j.x*y-j.y*x)*INVERSE_INERTIA;
}
function contacts(s,marks,ms){
 const m=dieAxes(s.q),corners=[],list=[];
 let strongest=0;
 for(let i=0;i<8;i++){
   const x=i&1?D:-D,y=i&2?D:-D,z=i&4?D:-D;
   corners.push([m[0]*x+m[3]*y+m[6]*z,m[1]*x+m[4]*y+m[7]*z,m[2]*x+m[5]*y+m[8]*z]);
 }
 for(let j=0;j<walls.length;j++){
   const [a,b,c,w]=walls[j],distance=s.x*a+s.y*b+s.z*c+w-R;
   if(distance>.651)continue;
   let penetration=0;
   for(const v of corners){
     const d=distance+a*v[0]+b*v[1]+c*v[2];
     if(d>.00009)continue;
     const x=v[0]-a*R,y=v[1]-b*R,z=v[2]-c*R;
     const tx=y*c-z*b,ty=z*a-x*c,tz=x*b-y*a;
     const vn=a*s.vx+b*s.vy+c*s.vz+tx*s.wx+ty*s.wy+tz*s.wz;
     const eff=1/(1+INVERSE_INERTIA*(tx*tx+ty*ty+tz*tz));
     strongest=Math.max(strongest,-vn);
     list.push({x,y,z,a,b,c,eff,goal:vn < -3.3?-(j?.39:.36)*vn:0,
       fric:j?.34:.48,n:0,fx:0,fy:0,fz:0});
     penetration=Math.max(penetration,-d);
   }
   s.x+=a*penetration;s.y+=b*penetration;s.z+=c*penetration;
 }
 if(!list.length)return;
 if(strongest>5){
   const prev=marks.at(-1);
   if(prev&&ms-prev.ms<44){prev.speed=Math.max(prev.speed,strongest);}
   else marks.push({ms,speed:strongest});
 }
 // Accumulated incremental impulses avoid adding a fresh bounce at each pass.
 for(let k=0;k<8;k++){
   for(const j of list){
     const {x,y,z,a,b,c}=j;
     let vx=s.vx+s.wy*z-s.wz*y,vy=s.vy+s.wz*x-s.wx*z,vz=s.vz+s.wx*y-s.wy*x;
     const approach=a*vx+b*vy+c*vz;
     const f=Math.max(-j.n,(j.goal-approach)*j.eff);
     j.n+=f;
     kick(s,j,a*f,b*f,c*f);
     vx=s.vx+s.wy*z-s.wz*y;vy=s.vy+s.wz*x-s.wx*z;vz=s.vz+s.wx*y-s.wy*x;
     const dot=vx*a+vy*b+vz*c;
     vx-=a*dot;vy-=b*dot;vz-=c*dot;
     const mag=vx*vx+vy*vy+vz*vz;
     if(mag<1e-12)continue;
     const parallel=vx*x+vy*y+vz*z;
     const mass=1/(1+INVERSE_INERTIA*(x*x+y*y+z*z-parallel*parallel/mag));
     let fx=j.fx-vx*mass,fy=j.fy-vy*mass,fz=j.fz-vz*mass;
     const total=length(fx,fy,fz),cap=j.fric*j.n;
     if(total>cap){const k=cap/total;fx*=k;fy*=k;fz*=k;}
     kick(s,j,fx-j.fx,fy-j.fy,fz-j.fz);j.fx=fx;j.fy=fy;j.fz=fz;
   }
 }
 if(s.z<.75){s.wx*=.991;s.wy*=.991;s.wz*=.985;}
}
export function rollDie(seed,record=true){
 const r=randomSource(seed),q=randomRotation(r);
 const s={x:(r()-.5)*.64,y:-.45+r()*.34,z:1.02+r()*.54,
   vx:(r()-.5)*13,vy:4+r()*10,vz:17+r()*16,
   wx:-(16+r()*23),wy:(r()-.5)*55,wz:(r()-.5)*43,q};
 const frames=[],marks=[];
 let stable=0,n=0;
 const save=ms=>{if(record)frames.push({ms,x:s.x,y:s.y,z:s.z,q:s.q});};
 save(0);
 for(n=1;n<=504;n++){
   s.vz-=GRAVITY*STEP;
   s.x+=s.vx*STEP;s.y+=s.vy*STEP;s.z+=s.vz*STEP;
   rotate(s);contacts(s,marks,n*DT_MS);
   if(n%4===0)save(n*DT_MS);
   if(s.z<.504&&length(s.wx,s.wy,s.wz)<.128&&length(s.vx,s.vy,s.vz)<.12)stable++;else stable=0;
   if(stable>=11)break;
 }
 const top=upperFace(s.q),time=Math.min(n,504)*DT_MS;
 if(n%4!==0)save(time);
 const ok=top.level>.9998&&stable>=11;
 return {seed,frames,marks,time,rest:s.q,settled:ok,value:ok?top.value:0};
}
export function dieAt(trajectory,ms){
 const frames=trajectory.frames;
 if(ms<=0)return frames[0];
 if(ms>=trajectory.time)return frames.at(-1);
 const i=Math.min(frames.length-2,Math.floor(ms/(DT_MS*4)));
 const a=frames[i],b=frames[i+1],t=clamp((ms-a.ms)/Math.max(.001,b.ms-a.ms),0,1);
 const q=a.q.map((v,i)=>v+(b.q[i]-v)*t);
 const d=Math.sqrt(q.reduce((n,m)=>n+m*m,0));
 return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,q:q.map(m=>m/d)};
}
// Roll data is independent of the card shuffle. A cocked die is discarded
// without ever entering the ranking. Only players tied for first throw again.
export function makeOpening(count,random){
 if(!Number.isInteger(count)||count<2||count>4)throw RangeError('入座人数须为 2 至 4');
 let seats=Array.from({length:count},(_,i)=>i),runs=[],duration=0;
 while(seats.length>1){
   const throws=seats.map((seat,i)=>{
     let die;
     for(let tries=0;tries<40;tries++){
       die=rollDie(random()>>>0,false);
       if(die.settled)break;
     }
     if(!die?.settled)throw Error('骰子未停稳，请重掷');
     return {seat,seed:die.seed,value:die.value,delay:i*51,time:die.time};
   });
   const best=Math.max(...throws.map(t=>t.value));
   seats=throws.filter(t=>t.value===best).map(t=>t.seat);
   const pace=Math.min(runs.length===0?2.10:1.52,1320/Math.max(...throws.map(t=>t.time)));
   const travel=Math.ceil(Math.max(...throws.map(t=>t.delay+t.time*pace)));
   const hold=seats.length>1?575:825;
   runs.push({throws,pace,travel,leaders:seats,at:duration,duration:travel+hold});
   duration+=travel+hold;
   if(runs.length>24)throw Error('连续同点，请重新开始');
 }
 return {winner:seats[0],runs,duration};
}
export function applyOpening(state,opening){
 if(!opening)return state;
 const players=state.players;
 const history=opening.runs.map(run=>run.throws.map(t=>players[t.seat].name+' '+t.value).join('、'));
 const msg='掷骰定先手 · '+history.join('，同点加掷 · ')+'。'+players[opening.winner].name+'先出牌';
 return {...state,turn:opening.winner,log:[...state.log,msg]};
}
