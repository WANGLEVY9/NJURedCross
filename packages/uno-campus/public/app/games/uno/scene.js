// WebGL 2. Shared solid bevel geometry for the stack, the old/new face, and moving cards.
import { $,asset,limit,center,reduceMotion } from './common.js';
import { TokenWorld,solidKinds } from './tokens.js';
import { transferPose,maskTransfers,releaseTransfer } from './dealing.js';
function makeCard(){
 const verts=[],idx=[]
 const steps=9, count=4*(steps+1)
 const rings=[[-.0085,.005,0,-1],[-.0068,.0018,.72,-.69],[-.003,.0,1,0],[.003,0,1,0],[.0068,.0018,.72,.69],[.0085,.005,0,1]]
 for(let k=0;k<rings.length;k++){
  let [z,b,rn,zn]=rings[k]
  for(let j=0;j<4;j++){
   for(let i=0;i<=steps;i++){
    const a=(j+i/steps)*Math.PI/2,c=Math.cos(a),s=Math.sin(a)
    const x=(j===0||j===3?.883:-.883)+(.117-b)*c
    const y=(j<=1?1.408:-1.408)+(.117-b)*s
    verts.push(x,y,z,c*rn,s*rn,zn,.5+x/2,.5-y/3.05)
    if(k===0)continue
    let m=k*count+j*(steps+1)+i,v=k*count+(j*(steps+1)+i+1)%count
    idx.push(m-count,v-count,v,m-count,v,m)
   }
  }
 }
 let off=(rings.length-1)*count
 for(let i=1;i<count-1;i++)idx.push(off,off+i,off+i+1,0,i+1,i)
 return [verts,idx]
}
function bindMesh(gl,[vertices,indices]){
 const vao=gl.createVertexArray();gl.bindVertexArray(vao)
 const a=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,a);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW)
 for(let [i,num,off] of [[0,3,0],[1,3,12],[2,2,24]]){
 gl.vertexAttribPointer(i,num,gl.FLOAT,false,32,off);gl.enableVertexAttribArray(i)
 }
 let b=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW)
 return [vao,indices.length]
}

const vertex=`#version 300 es
precision highp float;
layout(location=0)in vec3 point;
layout(location=1)in vec3 normal;
layout(location=2)in vec2 tex;
uniform vec2 viewport;
uniform vec4 crop;
uniform vec4 pose;        // center x,y in CSS pixels, z in scene units, ccw turn
uniform vec4 shape;       // half width, yaw, pitch, thickness
uniform vec4 shade;       // opacity, softness, shadow compression, highlight
out vec3 N;
out vec2 uv;
out vec2 place;
out vec2 pt;
out float side;
out float depth;
mat2 rot(float a){float c=cos(a);float s=sin(a);return mat2(c,s,-s,c);}
void main(){
 vec3 p;N=normal;uv=tex;side=normal.z;
 if(shade.x>0.){
   // Analytic soft shadow quad. Penumbra and offset depend on height.
   vec2 s=vec2((gl_VertexID&1)==1?1.:-1.,(gl_VertexID&2)==2?1.:-1.);
   pt=(vec2(1.,1.525)+shade.y*2.1)*s;
   p=vec3(pt*shape.x*vec2(shade.z,1.),0.);
   p.xy=rot(pose.w)*p.xy+vec2(.155,-.285)*pose.z;
 }else{
   pt=point.xy;
   p=point*shape.x;p.z*=shape.w;
   p.xz=rot(shape.y)*p.xz; N.xz=rot(shape.y)*N.xz;
   p.yz=rot(shape.z)*p.yz; N.yz=rot(shape.z)*N.yz;
   p.xy=rot(pose.w)*p.xy; N.xy=rot(pose.w)*N.xy;
   p.z+=pose.z;
   // One rigid camera transform for the whole piece. Projecting each corner
   // with a different height clamp visibly kinks a card when lifted.
   p.yz=rot(-.207)*p.yz; N.yz=rot(-.207)*N.yz;
   p.xz=rot(-.086)*p.xz; N.xz=rot(-.086)*N.xz;
 }
 depth=point.z/.0085;
 float perspective=1.-p.z/max(1240.,viewport.y*2.5);
 place=vec2(pose.x,viewport.y-pose.y)+p.xy/perspective;
 gl_Position=vec4(((place-crop.xy)/crop.zw*2.-1.)*perspective,-p.z/1050.,perspective);
}`;
const fragment=`#version 300 es
precision highp float;
in vec3 N;
in vec2 uv;
in vec2 place;
in vec2 pt;
in float side;
in float depth;
uniform sampler2D front;
uniform sampler2D back;
uniform vec4 shade;
uniform vec4 shape;
uniform vec2 viewport;
out vec4 outColor;
float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
void main(){
 if(shade.x>0.){
   vec2 d=abs(pt)-vec2(.883,1.408);
   float ds=length(max(d,0.))+min(max(d.x,d.y),0.)-.118;
   float coverage=1.-smoothstep(-shade.y,shade.y*1.55,ds);
   outColor=vec4(.004,.022,.016,coverage*shade.x);
   return;
 }
 vec3 n=normalize(N);
 vec3 light=normalize(vec3(-.52,.78,1.7));
 vec3 eye=normalize(vec3((.5-place/viewport)*.58,1.));
 vec3 h=normalize(light+eye);
 float spec=pow(max(0.,dot(h,n)),56.);
 float l=.701+.296*max(0.,dot(light,n));
 float grain=(hash(floor(uv*vec2(360.,550.)))-.5)*.016;
 vec3 ink=side<0.?texture(back,vec2(1.-uv.x,uv.y)).rgb:texture(front,uv).rgb;
 float sweep=1.-smoothstep(.0,.31,abs(uv.x+.43*uv.y-shade.w*2.05+.25));
 vec3 c=ink*(l+grain)+vec3(1.,.96,.83)*(.047*spec+sweep*.157*shade.w);
 if(abs(side)<.96){
   float band=.5+.5*sin(depth*7.854+uv.x*.64-uv.y*.31);
   // Paper fibres show as warm, fine bands in the cut edge only.
   float sheets=shape.w>2.1?(.092-.17*pow(band,2.5)+grain):0.;
   c=vec3(.996,.959,.858)*(l*.963+sheets)+spec*.24;
 }
 outColor=vec4(c,1.);
}`;
const BACK='back.webp';
const mix=(x,y,t)=>x+(y-x)*t;
const unit=v=>limit(v,0,1);
const smooth=v=>v*v*(3-2*v);
const arc=v=>4*v*(1-v);
function attach(gl,pg,kind,src){
 const sh=gl.createShader(kind);
 gl.shaderSource(sh,src);gl.compileShader(sh);
 if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
 gl.attachShader(pg,sh);gl.deleteShader(sh);
}
class CardWorld {
 constructor(canvas){
   const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true,
     stencil:false,depth:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
   if(!gl)throw Error('WebGL 2 不可用');
   this.gl=gl;
   const pg=gl.createProgram();
   attach(gl,pg,gl.VERTEX_SHADER,vertex);attach(gl,pg,gl.FRAGMENT_SHADER,fragment);gl.linkProgram(pg);
   if(!gl.getProgramParameter(pg,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pg));
   gl.useProgram(pg);
   const at=s=>gl.getUniformLocation(pg,s);
   this.crop=at('crop');this.size=at('viewport'); this.pose=at('pose');this.shape=at('shape');this.shade=at('shade');
   gl.uniform1i(at('front'),0);gl.uniform1i(at('back'),1);
   const [vao,count]=bindMesh(gl,makeCard());this.count=count;gl.bindVertexArray(vao);
   gl.clearColor(0,0,0,0);
   gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.depthFunc(gl.LEQUAL);
   this.texs=new Map();this.pg=pg;this.vao=vao;
   try{this.symbols=new TokenWorld(gl);}catch(err){this.symbols=null;this.symbolFailure=String(err);}
   gl.useProgram(pg);gl.bindVertexArray(vao);
 }
 texture(name,img,keep){
   const gl=this.gl;
   if(this.texs.has(name)){
     const t=this.texs.get(name);this.texs.delete(name);this.texs.set(name,t);return;
   }
   const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.generateMipmap(gl.TEXTURE_2D);
   this.texs.set(name,tex);
   // 只保留少量最近绘制的图，避免整副牌常驻显存。
   for(const key of this.texs.keys()){
      if(this.texs.size<=Math.max(8,keep.size))break;
      if(keep.has(key))continue;
      gl.deleteTexture(this.texs.get(key));this.texs.delete(key);
   }
 }
 start(w,h,dpr,region){
   const gl=this.gl,cv=gl.canvas;
   gl.useProgram(this.pg);gl.bindVertexArray(this.vao);
   const {left,top,width,height}=region;
   const W=Math.max(1,Math.round(width*dpr)),H=Math.max(1,Math.round(height*dpr));
   if(this.region!==region){
     Object.assign(cv.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
     this.region=region;
   }
   gl.uniform4f(this.crop,left,h-top-height,width,height);
   if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
   gl.viewport(0,0,cv.width,cv.height);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   gl.uniform2f(this.size,w,h);
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.texs.get(BACK));
   gl.activeTexture(gl.TEXTURE0);
 }
 shadow({x,y,z,w,spin=0,yaw=0},alpha=.59,soft=.1){
   const gl=this.gl;
   gl.disable(gl.DEPTH_TEST);
   gl.uniform4f(this.shade,alpha,soft,.38+.62*Math.abs(Math.cos(yaw)),0);
   gl.uniform4f(this.pose,x,y,z,spin);
   gl.uniform4f(this.shape,w/2,0,0,1);
   gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
 }
 card({name=BACK,x,y,z,w,spin=0,yaw=0,pitch=.082,t=1.68,glint=0}){
   const gl=this.gl;
   gl.enable(gl.DEPTH_TEST);
   gl.uniform4f(this.shade,0,0,0,glint);
   gl.uniform4f(this.pose,x,y,z,spin);
   gl.uniform4f(this.shape,w/2,yaw,pitch,t);
   gl.bindTexture(gl.TEXTURE_2D,this.texs.get(name));
   gl.drawElements(gl.TRIANGLES,this.count,gl.UNSIGNED_SHORT,0);
 }
}


// One RAF only while dealing, lifting, turning, landing, or resizing. CSS deck
// remains interactive when WebGL is unsupported, paused, or loses its context.
// Conservative flight bounds in CSS pixels. The light area and card mesh
// share a camera. Keep extra space for edge-on spins, shadows and foil tokens.
export function flightArea(full,deck,top,start,targets=[]){
 const side=top.w;
 let left=deck.x-1.24*side,right=top.x+1.52*side;
 let y0=Math.min(top.y-1.54*side,deck.y-side*1.25);
 let y1=Math.max(top.y+1.49*side,deck.y+1.35*side);
 function include(v,margin){
   if(!v)return;
   const pad=Math.max(side,v.w)*margin;
   left=Math.min(left,v.x-pad);right=Math.max(right,v.x+pad);
   y0=Math.min(y0,v.y-pad);y1=Math.max(y1,v.y+pad);
 }
 if(start)include(start,1.49);
 for(const t of targets)include(t.end,1.38);
 if(!Number.isFinite(left+right+y0+y1))return full;
 left=limit(Math.floor(left),0,full.width-1);
 y0=limit(Math.floor(y0),0,full.height-1);
 const w=limit(Math.ceil(right),left+1,full.width)-left;
 const h=limit(Math.ceil(y1),y0+1,full.height)-y0;
 if(w*h>full.width*full.height*.93)return full;
 return {left,top:y0,width:w,height:h};
}
export class Scene {
 constructor(){
   this.cv=$('scene');this.el=$('app');this.images=new Map();this.ticket=0;this.frames=0;this.misses=0;
   this.cv.addEventListener('webglcontextlost',e=>{
     e.preventDefault();this.world=null;this.unavailable=true;this.flat();
   });
   this.cv.addEventListener('webglcontextrestored',()=>{
     this.world=null;this.unavailable=false;this.show(this.view,null);
   });
   this.floats={};
   for(const id of ['deck','discard']){
     const el=$(id);
     // Keep a fixed hit target as the artwork moves. Device touch never
     // starts a hover loop. Only a hand resting on a real mouse can do so.
     const track=ev=>{
       if(ev.pointerType!=='mouse'||reduceMotion()||this.quality==='eco')return;
       if(this.cv.hidden||!this.world||this.busy||this.view?.phase!=='playing')return;
       const m=this.floats[id]??={amount:0,x:0,y:0,time:0,el};
       const b=m.box??=el.getBoundingClientRect();
       m.tx=limit((ev.clientX-b.left)/b.width*2-1,-1,1);
       m.ty=limit((ev.clientY-b.top)/b.height*2-1,-1,1);
       if(!m.over)m.since=performance.now();
       m.over=true;this.wake();
     };
     const leave=()=>{const m=this.floats[id];if(m&&m.over){m.over=false;this.wake();}};
     el.addEventListener('pointerenter',track);
     el.addEventListener('pointermove',track,{passive:true});
     el.addEventListener('pointerleave',leave);
     el.addEventListener('pointercancel',leave);
     el.addEventListener('click',leave);
     window.addEventListener('blur',leave);
   }
   const interrupt=()=>{
     if(this.batch?.length){const v=this.view;this.show(v,null);}
   };
   this.el.addEventListener('pointerdown',interrupt,{capture:true});
   this.el.addEventListener('keydown',interrupt,{capture:true});
   // User input interrupts a transfer. Layout and focus scroll events (for
   // example fitting six new cards) must not cancel their own deal.
   this.el.addEventListener('wheel',interrupt,{capture:true,passive:true});
   document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop();else this.show(this.view,null);});
 }
 choose(q){
   this.quality=q;this.slim=false;this.misses=0;
   if(q!=='eco')this.unavailable=false;
   this.show(this.view,null);
 }
 animatedPose(id,time){
   const m=this.floats[id];
   if(!m)return {lift:0,rx:0,ry:0,shine:0};
   if(reduceMotion()||this.busy)m.over=false;
   const dt=m.time?limit(time-m.time,1,70):16;
   const follow=1-Math.exp(-dt/76);
   m.time=time;
   m.amount+=((m.over?1:0)-m.amount)*(1-Math.exp(-dt/70));
   m.x+=(m.tx-m.x)*follow;
   m.y+=(m.ty-m.y)*follow;
   if(!m.over&&m.amount<.002){delete this.floats[id];return {lift:0,rx:0,ry:0,shine:0};}
   const t=(time-m.since)*.00226;
   // The edge under the cursor rises. Once the mouse rests, there is a slow,
   // very small rocking movement in depth. Motion is stopped on leave or blur.
   const a=m.amount;
   const bob=Math.sin(t);
   return {lift:a*(.199+.021*bob),rx:a*(.039-.088*m.y+.039*Math.sin(t+.58)),
     ry:a*(.104*m.x+.03*Math.cos(t*.78)),shine:a*(.43+.19*m.x+.08*bob)};
 }
 flat(){
   this.stop();this.el.dataset.marks='flat';this.el.classList.remove('modeled');this.cv.hidden=true;
   this.el.dataset.graphics=this.quality==='eco'?'eco':'flat';
 }
 stop(){
   if(this.batch)for(const entry of this.batch)releaseTransfer(entry);
   this.batch=null;
   ++this.ticket;cancelAnimationFrame(this.raf);this.raf=0;this.busy=null;this.floats={};this.previousTime=0;
 }
 async load(name){
   if(this.world.texs.has(name))return;
   if(!this.images.has(name)){
     const img=new Image();img.decoding='async';img.src=asset(name);
     this.images.set(name,img);
   }
   const img=this.images.get(name);
   if(!img.complete||!img.naturalWidth)await img.decode();
   return img;
 }
 geometry(){
   this.w=this.el.clientWidth;this.h=this.el.clientHeight;
   this.deck=center($('deck'));this.top=center($('discard'));
   const limitPx=this.quality==='high'?4.6e6:this.slim?1.05e6:2.35e6;
   this.full={left:0,top:0,width:this.w,height:this.h};
   // Allocate a small, supersampled surface for resting cards. A flight is
   // the only time a moving piece can travel beyond the centre of the table.
   const pad=this.top.w*1.38;
   const left=Math.max(0,Math.floor(this.deck.x-pad)),top=Math.max(0,Math.floor(Math.min(this.top.y,this.deck.y)-pad));
   this.region={left,top,width:Math.min(this.w,Math.ceil(this.top.x+pad))-left,
    height:Math.min(this.h,Math.ceil(Math.max(this.top.y,this.deck.y)+pad))-top};
   const ratio=devicePixelRatio||1;
   this.dpr=Math.min(Math.max(1.12,ratio),this.quality==='high'?2.5:this.slim?1.12:1.8,Math.sqrt(limitPx/Math.max(1,this.w*this.h)));
   this.nearDpr=Math.min(this.quality==='high'?3:this.slim?1.5:2.45,Math.max(1.58,ratio),Math.sqrt(1.48e6/(this.region.width*this.region.height)));
 }
 seat(n){
   const el=this.el.querySelector('[data-uno-seat="'+n+'"]');
   return n===this.view.seat?center($('shelf')):center(el?.querySelector('.fan')?.offsetWidth?el.querySelector('.fan'):el?.querySelector('.avatar'))||this.top;
 }
 async show(view,animation,origin,tracks=[]){
   this.stop();this.view=view;
   if(!view||view.phase==='lobby'||!view.top||this.el.inert||document.hidden||this.unavailable||this.quality==='eco'){
     this.flat();return;
   }
   const ticket=this.ticket;
   try{
     if(!this.world)this.world=new CardWorld(this.cv);
     const keep=new Set([BACK,view.top.image]);if(view.secondTop)keep.add(view.secondTop.image);
     if(!reduceMotion()&&tracks.length){
       this.batch=tracks;maskTransfers(tracks);
       for(const item of tracks)if(item.face)keep.add(item.face);
     }
     const entries=await Promise.all([...keep].map(async n=>[n,await this.load(n)]));
     if(ticket!==this.ticket)return;
     for(const [n,img] of entries)this.world.texture(n,img,keep);
     this.images.clear();this.geometry();
     if(animation&&!reduceMotion()){
       const e=animation;
       const play=e.type==='play';
       const who=e.who;
       let from=origin||this.seat(who);
       if(!origin)from={...from,w:this.top.w*.48};
       const to=this.seat(e.target??who);
       if(play||e.drawn>0||e.type==='opening'){
          const solid=play&&this.world.symbols&&solidKinds.includes(e.kind);
          const dealTime=tracks.reduce((v,t)=>Math.max(v,t.delay+t.duration),0)||Math.min(808,353+(e.drawn||0)*62);
          const duration=play?Math.max(solid?1040:e.kind==='number'?410:545,e.drawn?dealTime:0):dealTime;
          const area=flightArea(this.full,this.deck,this.top,play?from:null,tracks);
          this.busy={e,play,from,to,solid,at:performance.now(),duration,dealTime,area};
       }
     }
     this.el.dataset.marks=this.world.symbols?'solid':'flat';
     this.el.dataset.graphics=this.slim?'adaptive':'webgl2';
     this.cv.hidden=false;
     this.frame(performance.now());this.el.classList.add('modeled');
   }catch(err){
     if(ticket!==this.ticket)return;
     this.unavailable=true;this.failure=String(err);this.flat();
   }
 }
 wake(){if(!this.raf)this.raf=requestAnimationFrame(time=>{this.raf=0;this.frame(time);});}
 frame(time){
   const world=this.world,v=this.view;
   if(!world||!v||document.hidden||!this.top||this.cv.hidden)return;
   if(this.previousTime && time-this.previousTime>42 && this.busy){
     if(++this.misses>8&&this.quality==='auto'&&!this.slim){
       this.slim=true;this.dpr=Math.min(this.dpr,1.12);
       this.el.dataset.graphics='adaptive';
     }
   }
   this.previousTime=time;this.frames++;
   const {deck:d,top:p}=this;
   const lidPose=this.animatedPose('deck',time),topPose=this.animatedPose('discard',time);
   let active=!!(this.floats.deck||this.floats.discard);
   world.start(this.w,this.h,this.busy?this.dpr:this.nearDpr,this.busy?.area||this.region);
   const thickness=d.w*limit(v.drawPileCount*.00358,.021,.305);
   const deckBase={...d,x:d.x-thickness*.062,y:d.y+thickness*.11,pitch:.012};
   const old={...p,name:v.secondTop?.image||v.top.image,x:p.x-p.w*.035,y:p.y+4,w:p.w*.99,spin:.132,z:2,pitch:.025};
   const face={...p,name:v.top.image,z:4.8+topPose.lift*p.w,spin:-.072,pitch:.025+topPose.rx,yaw:topPose.ry,glint:topPose.shine};
   const action=this.busy;
   const elapsed=action?Math.max(0,time-action.at):0;
   const flight=action?.play&&elapsed<(action.e.kind==='number'?409:540);
   // Until a card touches down the former top stays still. The impulse
   // then nudges it aside. Tangential velocity decays under cloth friction.
   if(action?.play&&v.secondTop){
     const land=(action.e.kind==='number'?409:540)*.789;
     const u=unit((elapsed-land+18)/178),slip=1-(1-u)**3;
     old.spin=mix(-.072,.132,slip);old.z=mix(4.8,2,slip);
     old.x=mix(p.x,old.x,slip);old.y=mix(p.y,old.y,slip);
     old.w=mix(p.w,old.w,slip);
   }
   world.shadow({...d,z:thickness*.83+7,spin:.036},.49,.195);
   world.shadow({...d,z:thickness*.58,spin:.036},.66,.076);
   world.shadow({...p,z:12,spin:v.secondTop ? .125 : -.08},.6,.235);
   if(v.secondTop)world.shadow(old,.48,.065);
   // A few sections of the stack are fractionally offset, keeping the
   // visible edge proportional to the deal without drawing dozens of cards.
   const layers=this.slim?1:limit(Math.ceil(v.drawPileCount/24),1,4);
   const height=thickness/layers;
   for(let j=0;j<layers;j++){
     const k=layers-j-1;
     world.card({...deckBase,x:deckBase.x-height*.033*k,y:deckBase.y+height*.055*k,
       z:height*(j+.5),t:height/(d.w*.0085),spin:[.036,.021,.041,.026][k]});
   }
   const lid={...d,x:deckBase.x,y:deckBase.y,z:thickness+1+lidPose.lift*d.w,spin:.036,pitch:.012+lidPose.rx,yaw:lidPose.ry,glint:lidPose.shine};
   if(lidPose.lift)world.shadow(lid,lidPose.lift*.86,.085+lidPose.lift*.52);
   world.card(lid);
   if(v.secondTop)world.card(old);
   if(!flight){
     world.shadow(face,.50-topPose.lift*.94,.068+topPose.lift*.86);
     world.card(face);
   }
   if(action){
     if(flight)this.launch(action,face,elapsed/(action.e.kind==='number'?409:540));
     if(this.batch)this.deal(elapsed,lid);
     if(action.solid)world.symbols.effect(action.e,elapsed,p,this.w,this.h,action.area);
     if(elapsed>=action.duration){this.busy=null;this.batch=null;}
     active=true;
   }
   if(active)this.wake();else this.previousTime=0;
 }
 launch({e,from},dest,t){
   // The hand is picked up first; after release the centre travels on a short
   // ballistic arc. A brief impact rocks around the lower edge and settles.
   const u=smooth(unit((t-.105)/.687)),lift=smooth(unit(t/.18))*(1-smooth(unit((t-.38)/.412)));
   const arcH=arc(u)*(from.held?.28:1),snap=unit((t-.787)/.213),bounce=Math.sin(snap*Math.PI)*Math.exp(-snap*2);
   const h=dest.w,forward=e.who===this.view.seat,sign=from.x>dest.x?-1:1;
   const z=dest.z+h*((from.held?.265*(1-u):.205*lift)+.735*arcH+.19*bounce);
   const w=mix(Math.max(23,Math.min(from.w,h*1.2)),h,u)*(1+(from.held?0:.06*lift));
   const x=mix(from.x,dest.x,u)+sign*h*.24*arcH;
   const y=mix(from.y,dest.y,u)-h*((from.held?0:.12)*lift+.075*arcH);
   const yaw=forward?(from.yaw||0)*(1-u)-.29*sign*arcH:sign*(1-smooth(unit(u*1.4)))*Math.PI;
   const spin=mix(from.spin||0,dest.spin,u)+sign*(.25*arcH+.063*bounce);
   const piece={name:e.card.image,x,y,w,z,spin,yaw,pitch:mix(from.pitch??.09,dest.pitch,u)+.28*arcH-.063*lift+.095*bounce,glint:unit(t*1.27)};
   this.world.shadow({...piece,z:z*.88},.53-.37*arcH,.079+z/h*.25);
   this.world.card(piece);
 }
 deal(ms,lid){
   for(const track of this.batch){
     if(track.done||ms<track.delay)continue;
     if(track.hush===undefined&&track.first&&track.me){
       track.hush=true;this.busy.e.onSound?.(track.slot);
     }
     const t=(ms-track.delay)/track.duration;
     if(t>=1){releaseTransfer(track);continue;}
     const obj=transferPose(lid,track,t);
     this.world.shadow(obj,.37-.19*arc(t),.12+.165*arc(t));
     this.world.card(obj);
   }
 }
}
