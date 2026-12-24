// Custom rounded 3D die. UVs are signed local coordinates on each face.
// Coordinate order (front, north, east, west, south, back) matches upperFace.
import {dieAxes} from './dice.js';
const dyes=[[.94,.285,.382],[.145,.612,.925],[.608,.432,.931],[.977,.534,.16]];
const planes=[
  [[1,0,0],[0,1,0],[0,0,1]], [[-1,0,0],[0,0,1],[0,1,0]],
  [[0,1,0],[0,0,1],[1,0,0]],[[0,-1,0],[0,0,1],[-1,0,0]],
  [[1,0,0],[0,0,1],[0,-1,0]],[[-1,0,0],[0,1,0],[0,0,-1]]
];
export function dieMesh(){
 const vertices=[],indices=[],r=.127,d=.5-r;
 const e=[-.5,-.465,-.433,-.401,-d,d,.401,.433,.465,.5];
 const count=e.length;
 for(const [index,[U,V,N]] of planes.entries()){
    const begin=vertices.length/9;
    for(const y of e)for(const x of e){
      const box=U.map((u,k)=>u*x+V[k]*y+N[k]*.5);
      const nearest=box.map(c=>Math.max(-d,Math.min(c,d)));
      const dir=box.map((c,k)=>c-nearest[k]);
      const len=Math.hypot(...dir),normal=dir.map(c=>c/len);
      const p=nearest.map((c,k)=>c+r*normal[k]);
      vertices.push(...p,...normal,x,y,index+1);
    }
    for(let y=0;y<count-1;y++)for(let x=0;x<count-1;x++){
      const k=begin+y*count+x;
      indices.push(k,k+1,k+count,k+count,k+1,k+count+1);
    }
 }
 return {vertices,indices};
}
const vtx=`#version 300 es
precision highp float;
layout(location=0)in vec3 point;
layout(location=1)in vec3 normal;
layout(location=2)in vec3 local;
uniform mat3 rotation;
uniform vec3 centre;
uniform vec2 fit;
uniform float shadow;
out vec3 N;
out vec3 uv;
out vec3 world;
void main(){
  vec3 p;
  if(shadow>0.){
    vec2 st=vec2((gl_VertexID&1)==1?1.:-1.,(gl_VertexID&2)==2?1.:-1.);
    float h=centre.z-.5;
    uv=vec3(st,0.);
    p=vec3(st*vec2(.86,.77)*(1.+h*.11)+centre.xy+vec2(.11,-.14)*centre.z,0.);
    N=vec3(0.,0.,1.);
  }else{
    p=rotation*point+centre;
    N=rotation*normal;uv=local;
  }
  const float a=.255;
  mat2 cam=mat2(cos(a),-sin(a),sin(a),cos(a));
  p.yz=cam*p.yz;
  world=p;
  float perspective=1.-p.z*.036;
  p.y-=.283;
  gl_Position=vec4(fit*p.xy,-p.z*.11,perspective);
}`;
const frag=`#version 300 es
precision highp float;
in vec3 N;
in vec3 uv;
in vec3 world;
uniform vec3 dye;
uniform vec3 centre;
uniform float shadow;
out vec4 result;
vec2 nearer(vec2 a,vec2 b){return dot(a,a)<dot(b,b)?a:b;}
vec2 pip(vec2 t,float face){
 float k=.214;
 if(face<1.5)return t;
 vec2 diag=t-(step(.0,t.x+t.y)*2.-1.)*k;
 if(face<2.5)return diag;
 if(face<3.5)return nearer(t,diag);
 vec2 four=t-(step(vec2(.0),t)*2.-1.)*k;
 if(face<4.5)return four;
 if(face<5.5)return nearer(t,four);
 return nearer(four,vec2(t.x-(step(.0,t.x)*2.-1.)*k,t.y));
}
void main(){
 if(shadow>0.){
   float h=max(0.,centre.z-.5);
   float weight=exp(-h*.89);
   float sd=length(uv.xy);
   float contact=1.-smoothstep(.4,.76,sd);
   float soft=1.-smoothstep(.0,1.,sd);
   result=vec4(.012,.035,.086,weight*(.35*contact+.36*soft)+.13*soft);
   return;
 }
 vec3 n=normalize(N);
 const vec3 view=vec3(.0,-.252,.968);
 vec3 l=normalize(vec3(-.54,.33,.97));
 vec3 h=normalize(l+view);
 float baseLight=.70+.32*max(dot(l,n),0.);
 float side=pow(1.-max(0.,dot(view,n)),4.);
 float gleam=pow(max(0.,dot(n,h)),37.);
 float glint=pow(max(0.,dot(n,normalize(vec3(.14,-.63,.64)))),65.);
 float top=pow(max(0.,dot(n,normalize(vec3(-.12,.23,.94)))),18.);
 float ambient=smoothstep(.07,.52,world.z+.24*world.y);
 vec3 col=dye*(baseLight+.067*ambient+.025*top);
 col+=vec3(.90,.98,1.)*(.37*gleam+.28*glint+.07*top+.22*side);
 col+=vec3(.51,.75,1.)*.097*max(0.,dot(n,vec3(.89,.23,.29)));
 // Gradual concave normals and an occlusion crescent in each inlaid pip.
 vec2 q=pip(uv.xy,uv.z);
 float radius=uv.z<1.5?.109:uv.z<5.5?.079:.071;
 float dist=length(q)/radius;
 float aa=clamp(fwidth(dist)*.62,.02,.31);
 float inner=1.-smoothstep(.81-aa,.81+aa,dist);
 float lip=1.-smoothstep(1.02-aa,1.02+aa,dist);
 float ramp=clamp(dot(q/radius,vec2(.49,-.70))+.59,.0,1.);
 vec3 porcelain=vec3(.99,.996,1.)*(.78+.17*max(0.,n.z)+.047*ramp);
 porcelain*=1.-.17*smoothstep(.35,.91,dist)*(1.-ramp);
 col=mix(col,mix(col*.41+vec3(ramp*.18),porcelain,inner),lip);
 result=vec4(col,1.);
}`;
function compile(gl,pg,kind,text){
 const sh=gl.createShader(kind);gl.shaderSource(sh,text);gl.compileShader(sh);
 if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
 gl.attachShader(pg,sh);gl.deleteShader(sh);
}
export class DiceWorld{
 constructor(canvas){
   const gl=this.gl=canvas.getContext('webgl2',{alpha:true,depth:true,antialias:true,powerPreference:'low-power'});
   if(!gl)throw Error('当前浏览器使用简化骰子');
   const pg=gl.createProgram();
   compile(gl,pg,gl.VERTEX_SHADER,vtx);compile(gl,pg,gl.FRAGMENT_SHADER,frag);
   gl.linkProgram(pg);if(!gl.getProgramParameter(pg,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pg));
   gl.useProgram(pg);
   const {vertices,indices}=dieMesh();
   const vao=gl.createVertexArray();gl.bindVertexArray(vao);
   gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
   for(let i=0;i<3;i++){
     gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,i*12);gl.enableVertexAttribArray(i);
   }
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
   gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
   this.count=indices.length;
   for(const u of ['centre','rotation','fit','dye','shadow'])this[u]=gl.getUniformLocation(pg,u);
   gl.enable(gl.BLEND);
   gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
   gl.clearColor(0,0,0,0);
 }
 size(board,boxes,save){
    const cv=this.gl.canvas;
    const d=Math.min(save?1.25:2.4,Math.max(1.4,devicePixelRatio),Math.sqrt(1.05e6/Math.max(1,board.width*board.height)));
    cv.width=Math.max(1,Math.round(board.width*d));cv.height=Math.max(1,Math.round(board.height*d));
    this.slots=boxes.map(box=>{
      const a=box.getBoundingClientRect();
      const w=Math.round(a.width*d),h=Math.round(a.height*d);
      return {x:Math.round((a.left-board.left)*d),y:Math.round((board.bottom-a.bottom)*d),w,h,
        scale:Math.min(w*.388,h*.317)};
    });
 }
 draw(poses){
   const gl=this.gl;
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   for(const [i,p] of poses.entries()){
     if(!p)continue;
     const {x,y,w,h,scale}=this.slots[i];
     gl.viewport(x,y-Math.floor(h*.25),w,h+Math.floor(h*.25)*2);
     gl.uniformMatrix3fv(this.rotation,false,dieAxes(p.q));
     gl.uniform3f(this.centre,p.x,p.y,p.z);
     gl.uniform3fv(this.dye,dyes[i]);
     gl.uniform2f(this.fit,scale*2/w,scale*2/(h+Math.floor(h*.25)*2));
     gl.uniform1f(this.shadow,1);
     gl.disable(gl.DEPTH_TEST);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
     gl.enable(gl.DEPTH_TEST);gl.uniform1f(this.shadow,0);
     gl.drawElements(gl.TRIANGLES,this.count,gl.UNSIGNED_SHORT,0);
   }
 }
}
