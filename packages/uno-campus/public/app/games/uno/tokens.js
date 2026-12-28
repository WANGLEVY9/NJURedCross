// Solid, bevelled action symbols. Outlines are original geometry in units of
// a card's width. Each extruded contour has a front, a rounded lip, and a side.
// Triangulation uses horizontal strips with an even/odd fill rule (holes too).
const turn=(p,q,t)=>[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t];
const normal=(a,b)=>{
 const x=b[0]-a[0],y=b[1]-a[1],mag=Math.hypot(x,y)||1;
 return [y/mag,-x/mag];
};
const orientation=ring=>ring.reduce((sum,[x,y],i)=>{
 const [u,v]=ring[(i+1)%ring.length];return sum+x*v-y*u;
},0);
function inset(ring,d){
 return ring.map((p,i)=>{
   const a=normal(ring[(i+ring.length-1)%ring.length],p);
   const b=normal(p,ring[(i+1)%ring.length]);
   const scale=d/Math.max(.48,1+a[0]*b[0]+a[1]*b[1]);
   return [p[0]-(a[0]+b[0])*scale,p[1]-(a[1]+b[1])*scale];
 });
}
function extrude(points,input,rim=.015,deep=.127){
 const rings=input.map((ring,i)=>Math.sign(orientation(ring))===(i?-1:1)?ring:ring.slice().reverse());
 const cap=rings.map(r=>inset(r,rim));
 const tri=(a,b,c,n)=>{for(const p of [a,b,c])points.push(...p,...n);};
 const quad=(a,b,c,d,n)=>{tri(a,b,c,n);tri(a,c,d,n);};
 const all=cap.flatMap(r=>r.map((p,i)=>[p,r[(i+1)%r.length]]));
 const bands=[...new Set(cap.flat().map(p=>p[1]))].sort((a,b)=>a-b);
 const on=(edge,y)=>turn(edge[0],edge[1],(y-edge[0][1])/(edge[1][1]-edge[0][1]));
 for(let i=1;i<bands.length;i++){
   const lo=bands[i-1],hi=bands[i],mid=(lo+hi)/2;
   if(hi-lo<1e-7)continue;
   const edges=all.filter(([a,b])=>(a[1]>mid)!==(b[1]>mid))
    .sort((a,b)=>on(a,mid)[0]-on(b,mid)[0]);
   for(let j=0;j+1<edges.length;j+=2){
     const a=edges[j],b=edges[j+1];
     for(const z of [0,-deep]){
       quad([...on(a,lo),z],[...on(b,lo),z],[...on(b,hi),z],[...on(a,hi),z],[0,0,z===0?1:-1]);
     }
   }
 }
 rings.forEach((ring,i)=>{
   const c=cap[i];
   for(let j=0;j<ring.length;j++){
     const k=(j+1)%ring.length,n=normal(ring[j],ring[k]);
     quad([...c[j],0],[...c[k],0],[...ring[k],-rim],[...ring[j],-rim],[n[0]*.707,n[1]*.707,.707]);
     quad([...ring[j],-rim],[...ring[k],-rim],[...ring[k],-deep+rim],[...ring[j],-deep+rim],[...n,0]);
     quad([...c[j],-deep],[...c[k],-deep],[...ring[k],-deep+rim],[...ring[j],-deep+rim],[n[0]*.707,n[1]*.707,-.707]);
   }
 });
}
function arc(radius,a,b,n=24){
 return Array.from({length:n+1},(_,i)=>{
   const t=(a+(b-a)*i/n)*Math.PI/180;return [radius*Math.cos(t),radius*Math.sin(t)];
 });
}
function translate(r,x,y){return r.map(p=>[p[0]+x,p[1]+y]);}
function soft(ring,r=.022){
 const result=[];
 ring.forEach((p,i)=>{
   const near=a=>{const dist=Math.hypot(p[0]-a[0],p[1]-a[1]);return turn(p,a,Math.min(.35,r/(dist||1)));};
   const a=near(ring[(i+ring.length-1)%ring.length]),b=near(ring[(i+1)%ring.length]);
   result.push(a,turn(turn(a,p,.5),turn(p,b,.5),.5),b);
 });
 return result;
}
function bez(p,a,b,c,n=6){
 return Array.from({length:n},(_,i)=>{
  const t=(i+1)/n,s=1-t;
  return p.map((v,j)=>s*s*s*v+3*t*s*s*a[j]+3*s*t*t*b[j]+t*t*t*c[j]);
 });
}
export function tokenMesh(name){
 const data=[];
 if(name==='four'||name==='two'){
   const plus=soft([[-.246,.083],[-.082,.083],[-.082,.25],[.082,.25],[.082,.083],[.246,.083],
     [.246,-.083],[.082,-.083],[.082,-.25],[-.082,-.25],[-.082,-.083],[-.246,-.083]],.032);
   extrude(data,[translate(plus,-.381,.0)],.012);
   if(name==='four'){
     const path=soft([[.29,.41],[.53,.41],[.53,-.063],[.632,-.063],[.632,-.22],[.53,-.22],
      [.53,-.41],[.326,-.41],[.326,-.22],[-.048,-.22],[-.048,-.055]],.023);
     extrude(data,[path,[[.329,.201],[.144,-.063],[.329,-.063]]],.011);
   }else{
     const path=[[-.015,.22],...bez([-.015,.22],[.036,.504],[.609,.521],[.609,.188],12),
       ...bez([.609,.188],[.609,.012],[.449,-.054],[.263,-.222],8),
       [.617,-.222],[.617,-.403],[-.016,-.403],[-.016,-.266],
       ...bez([-.016,-.266],[.045,-.126],[.402,.076],[.402,.177],8),
       ...bez([.402,.177],[.402,.292],[.215,.302],[.176,.174],8)];
     extrude(data,[path],.012);
   }
 }else if(name==='reverse'){
   const inner=arc(.617,58,167,25).map(([x,y],i)=>{
     const q=1+.276*(i/25)**2;return [x*q,y*q];
   });
   const arcBody=[...arc(.813,169,58),[.495,.802],[.754,.351],[.24,.407],...inner];
   for(const n of [1,-1])extrude(data,[arcBody.map(([x,y])=>[x*n,y*n])],.018,.112);
 }else if(name==='skip'){
   const circle=arc(.55,0,360,44).slice(0,-1);
   const hole=arc(.408,56,214,19);
   extrude(data,[circle,hole,hole.map(([x,y])=>[-x,-y])],.015,.095);
 }else if(name==='slice'){
   extrude(data,[[...arc(.91,4,84,14),...arc(.786,84,4,14)]],.014,.064);
 }
 return data;
}

const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 norm;
uniform vec4 pose;
uniform vec4 rotation;
uniform vec2 viewport;
uniform vec4 crop;
uniform float silhouette;
out vec3 N;
out vec3 uv;
mat2 turn(float t){float c=cos(t),s=sin(t);return mat2(c,s,-s,c);}
void main(){
 vec3 v=position;
 N=norm;uv=position;
 v.x*=rotation.w;N.x*=rotation.w;
 v.xy=turn(rotation.z)*v.xy;N.xy=turn(rotation.z)*N.xy;
 v.xz=turn(rotation.y)*v.xz;N.xz=turn(rotation.y)*N.xz;
 v.yz=turn(rotation.x)*v.yz;N.yz=turn(rotation.x)*N.yz;
 float w=1.-v.z*.18;
 vec2 xy=vec2(pose.x,viewport.y-pose.y)+pose.z*(v.xy/w+silhouette*vec2(.032,-.067));
 gl_Position=vec4(((xy-crop.xy)/crop.zw*2.-1.)*w,-v.z*.38,w);
}`;
const frag=`#version 300 es
precision highp float;
in vec3 N;
in vec3 uv;
uniform vec4 pose;
uniform vec3 tint;
uniform float silhouette;
uniform float flash;
uniform float ceramic;
out vec4 color;
void main(){
 if(silhouette>.5){if(uv.z<-.0001)discard;color=vec4(.02,.046,.12,.26*pose.w);return;}
 vec3 n=normalize(N);
 vec3 light=normalize(vec3(-.43,.82,1.5));
 float facing=clamp(n.z,.0,1.);
 float gloss=pow(max(dot(n,normalize(light+vec3(0.,0.,1.))),0.),37.);
 float spec=pow(max(dot(n,normalize(vec3(.45,-.28,.9))),0.),65.);
 vec3 front=mix(tint,mix(tint,vec3(1.),.81+uv.y*.18),ceramic);
 vec3 m=mix(tint*.66,front,smoothstep(.57,.881,facing));
 float sweep=1.-smoothstep(.0,.22,abs(uv.x+uv.y*.52-2.6*flash+1.24));
 float band=smoothstep(.13,.64,abs(n.z))*(1.-smoothstep(.76,.99,abs(n.z)));
 vec3 rgb=m*(.66+.36*max(.0,dot(n,light)))+
  vec3(.82,.92,1.)*(.14*gloss+.34*spec+.19*band+.39*sweep*facing)+tint*.041;
 color=vec4(rgb,pose.w);
}`;
const palette=[[1,.33,.42],[1,.74,.24],[.19,.85,.61],[.24,.62,1]];
const lookup={r:0,y:1,g:2,b:3};
const clamp=v=>Math.min(1,Math.max(0,v));
const ease=x=>1-(1-clamp(x))**3;
const PI=Math.PI;
export const solidKinds=['wild4','wild','draw2','reverse','skip'];
export class TokenWorld{
 constructor(gl){
   this.gl=gl;const pg=this.program=gl.createProgram();
   for(const [src,kind] of [[vertex,gl.VERTEX_SHADER],[frag,gl.FRAGMENT_SHADER]]){
     const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);
     if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
     gl.attachShader(pg,sh);gl.deleteShader(sh);
   }
   gl.linkProgram(pg);if(!gl.getProgramParameter(pg,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pg));
   for(const k of ['pose','rotation','viewport','crop','tint','silhouette','flash','ceramic'])this[k]=gl.getUniformLocation(pg,k);
   this.vao=gl.createVertexArray();gl.bindVertexArray(this.vao);
   const positions=[];this.meshes={};
   for(const n of ['two','four','reverse','skip','slice']){
     const data=tokenMesh(n);this.meshes[n]=[positions.length/6,data.length/6];positions.push(...data);
   }
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(positions),gl.STATIC_DRAW);
   for(let i=0;i<2;i++){gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);gl.enableVertexAttribArray(i);}
   gl.bindVertexArray(null);
 }
 draw({type,x,y,size,pitch=0,yaw=0,spin=0,mirror=1,alpha,ink,white=0,shine=0},silhouette){
   const gl=this.gl;
   gl.uniform4f(this.pose,x,y,size,alpha);gl.uniform4f(this.rotation,pitch,yaw,spin,mirror);
   gl.uniform3fv(this.tint,ink);gl.uniform1f(this.ceramic,white);gl.uniform1f(this.flash,shine);
   gl.uniform1f(this.silhouette,silhouette);
   gl.drawArrays(gl.TRIANGLES,...this.meshes[type]);
 }
 effect(e,elapsed,p,width,height,area){
   const r=p.w,gl=this.gl,items=[];
   const t=clamp((elapsed-294)/746);
   if(!t||t>=1)return;
   const tone=palette[lookup[e.color]]||palette[3],phase=ease(t*3.34);
   const opacity=clamp(t*10)*clamp((1-t)*5);
   const out=ease((t-.76)*4.17);
   const speed=(1-Math.exp(-t*6.3)*Math.cos(10.75*t));
   if(e.kind==='wild'||e.kind==='wild4'){
     for(let k=0;k<4;k++){
       items.push({type:'slice',x:p.x,y:p.y-r*.07,
         size:r*(.42+.63*phase)*(1-out*.4),spin:PI*(k*.5+.78*ease(t*1.32)+.37*t),
         pitch:.66-.52*phase+.24*Math.sin(PI*t),yaw:.18*Math.cos(t*PI),alpha:opacity*.99,
         ink:palette[k],shine:t});
     }
   }
   if(e.kind==='reverse'){
     const direction=e.direction===1?1:-1;
     items.push({type:'reverse',x:p.x,y:p.y-r*.085*phase,
       size:r*(.4+.59*phase+.078*t),spin:PI*(.29-1.57*(1-(1-t)**1.54)),mirror:direction,
       pitch:-.67*Math.cos(PI*t)+.06,yaw:.26*Math.sin(t*PI*2),alpha:opacity,
       ink:[.285,.656,1],white:.76,shine:t*1.35});
   }else if(e.kind==='wild4'||e.kind==='draw2'||e.kind==='skip'){
     items.push({type:e.kind==='wild4'?'four':e.kind==='draw2'?'two':'skip',
       x:p.x,y:p.y-r*(.068+phase*.135+.26*out-.03*Math.sin(t*PI*3)),
       size:r*(.22+.676*speed)*(1-.19*out),spin:.084+.16*(1-phase)-.043*t,
       pitch:-.87*(1-phase)+.12*Math.sin(2*PI*t),yaw:.46*(1-phase)+.097*Math.cos(PI*t*2),
       ink:e.kind==='skip'?palette[0]:tone,white:e.kind==='skip'?.03:1,alpha:opacity,shine:t*1.43});
   }
   if(!items.length)return;
   gl.useProgram(this.program);gl.bindVertexArray(this.vao);gl.uniform2f(this.viewport,width,height);
   gl.uniform4f(this.crop,area.left,height-area.top-area.height,area.width,area.height);
   gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);
   for(const pass of [1,0]){
      gl.clear(gl.DEPTH_BUFFER_BIT);
      for(const item of items)this.draw(item,pass);
   }
   gl.depthFunc(gl.LEQUAL);
 }
}
