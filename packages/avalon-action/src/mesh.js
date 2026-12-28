// Geometry and material bindings used by the table and the offline pawn renderer.
export const common=`#version 300 es
precision highp float;
uniform vec4 gate;
uniform vec4 lens;
vec4 camera(vec3 p) {
 float d=lens.x+gate.x*p.y-gate.y*p.z;
 return vec4(p.x*lens.y, (1.-2.*lens.w)*d + lens.z*(gate.y*p.y+gate.x*p.z),d-9.,d);
}
`;
export const pieceVert=common+`
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 material;
layout(location=3) in vec4 pigment;
uniform vec4 move;
uniform vec2 angle;
uniform vec3 coat;
out vec3 n;
out vec3 viewPoint;
out float shade;
flat out float metallic;
flat out float rough;
flat out int printed;
out vec3 albedo;
vec3 yaw(vec3 p){
 return vec3(angle.x*p.x-angle.y*p.y,angle.y*p.x+angle.x*p.y,p.z);
}
vec3 axis(vec3 p){
 return vec3(p.x,gate.y*p.y+gate.x*p.z,-gate.x*p.y+gate.y*p.z);
}
void main(){
 vec3 q=yaw(point/7000.+vec3(0.,0.,2.448));
 vec3 p=vec3(move.xy,move.w)+q*move.z;
 n=axis(yaw(normal));viewPoint=axis(p)*(16.7/lens.x);
 shade=material.x/255.;
 metallic=material.y/255.;
 printed=int(material.z)>>7;
 rough=float(int(material.z)&127)/127.;
 if(printed==1) albedo=vec3((pigment.xz+256.*pigment.yw)/65535.,0.);
 else albedo=pigment.w>230.?coat:pow(pigment.rgb/255.,vec3(2.2));
 gl_Position=camera(p);
}`;
export function createProgram(gl,vertex,fragment){
 const p=gl.createProgram();
 for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
  const sh=gl.createShader(kind);gl.shaderSource(sh,src);gl.compileShader(sh);
  if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));
  gl.attachShader(p,sh);gl.deleteShader(sh);
 }
 gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
 const u=Object.create(null);
 for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);++i){
  const name=gl.getActiveUniform(p,i).name;u[name]=gl.getUniformLocation(p,name)
 }
 return {p,u}
}
export function object(gl,buf,body=false){
 const [count,n]=new Uint32Array(buf,0,2),stride=body?10:16;
 const vao=gl.createVertexArray();gl.bindVertexArray(vao);
 const v=gl.createBuffer(),i=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,new Uint8Array(buf,8,count*stride),gl.STATIC_DRAW);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,i);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(buf,8+count*stride,n),gl.STATIC_DRAW);
 gl.vertexAttribPointer(0,3,gl.SHORT,false,stride,0);gl.vertexAttribPointer(1,3,gl.BYTE,true,stride,6);
 gl.vertexAttribPointer(2,body?1:3,gl.UNSIGNED_BYTE,false,stride,9);
 if(!body)gl.vertexAttribPointer(3,4,gl.UNSIGNED_BYTE,false,stride,12);
 for(let j=0;j<(body?3:4);j++)gl.enableVertexAttribArray(j);
 // Keep a view of the two small piece meshes for the selection clearance check.
 // The table mesh itself never moves.
 return {vertices:body?null:new Int16Array(buf,8,count*8),
  draw(){gl.bindVertexArray(vao);gl.drawElements(gl.TRIANGLES,n,gl.UNSIGNED_SHORT,0)},
  remove(){gl.deleteVertexArray(vao);gl.deleteBuffer(v);gl.deleteBuffer(i)}}
}
