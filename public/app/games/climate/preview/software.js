// Software path for offline machines without WebGL 2. It consumes the same Three.js
// scene graph, indexed triangles and perspective camera. No screenshots or identity art.
import { Matrix4, Matrix3, Vector3, Color } from 'three';

const cache=new WeakMap();
function pixels(texture){
  const source=texture?.image;
  if(!source)return null;
  if(cache.has(source))return cache.get(source);
  if(source.data)return source;
  const canvas=document.createElement('canvas');
  const width=canvas.width=source.naturalWidth||source.width;
  const height=canvas.height=source.naturalHeight||source.height;
  const c=canvas.getContext('2d',{willReadFrequently:true});
  c.drawImage(source,0,0);
  const bitmap=c.getImageData(0,0,width,height);
  cache.set(source,bitmap);
  return bitmap;
}

// Screen x, y, 1/w, colour, u/w, v/w. The reciprocal depth also orders fragments.
const stride=8;
const light=new Vector3(-2.35,3.2,1.6).normalize();
const half=new Vector3(),normal=new Vector3(),base=new Color();
const modelView=new Matrix4(),mvp=new Matrix4(),matNormal=new Matrix3();
function transform(mesh,camera,out,width,height){
  const {position,normal:normals,uv}=mesh.geometry.attributes;
  const mat=mesh.material;
  const pos=position.array,n=normals?.array,tex=uv?.array;
  const world=mesh.matrixWorld;
  const m=mvp.multiplyMatrices(camera.projectionMatrix,modelView.multiplyMatrices(camera.matrixWorldInverse,world)).elements;
  matNormal.getNormalMatrix(world);
  half.copy(camera.position).normalize().add(light).normalize();
  base.copy(mat.color).convertLinearToSRGB().multiplyScalar(255);
  const metal=mat.metalness||0;
  for(let i=0;i<position.count;i++){
    const s=i*stride,x=pos[3*i],y=pos[3*i+1],z=pos[3*i+2];
    const d=1/(m[3]*x+m[7]*y+m[11]*z+m[15]);
    out[s]=width*(1+(m[0]*x+m[4]*y+m[8]*z+m[12])*d)*.5;
    out[s+1]=height*(1-(m[1]*x+m[5]*y+m[9]*z+m[13])*d)*.5;
    out[s+2]=d;
    let diffuse=1,glint=0;
    if(!mat.isMeshBasicMaterial&&n){
      normal.fromArray(n,3*i).applyNormalMatrix(matNormal);
      const sun=Math.max(0,normal.dot(light));
      diffuse=.63+sun*.42+normal.y*.065;
      if(metal>.02){
        const highlight=Math.max(0,normal.dot(half));
        const view=Math.min(1,Math.max(0,normal.y*.58+normal.z*.74));
        const sheen=.5+.5*Math.sin(normal.y*13+normal.x*3.3);
        diffuse+=metal*(sheen*.39-.18+Math.pow(1-view,3)*.16);
        glint=metal*(115*Math.pow(highlight,34)+17*sheen);
      }
    }
    out[s+3]=base.r*diffuse+glint;
    out[s+4]=base.g*diffuse+glint*.92;
    out[s+5]=base.b*diffuse+glint*.78;
    if(tex){
      out[s+6]=tex[2*i]*d;
      out[s+7]=(mat.map?.flipY?1-tex[2*i+1]:tex[2*i+1])*d;
    }
  }
}

function triangles(target,depth,vertices,index,map,transparent){
  const {data,width:w,height:h}=target;
  const buffer=map?.data,tw=map?.width,th=map?.height;
  const v=vertices;
  for(let i=0;i<index.length;i+=3){
    const a=index[i]*stride,b=index[i+1]*stride,c=index[i+2]*stride;
    const ax=v[a],ay=v[a+1],bx=v[b],by=v[b+1],cx=v[c],cy=v[c+1];
    const abx=bx-ax,aby=by-ay,acx=cx-ax,acy=cy-ay;
    const area=abx*acy-aby*acx;
    if(area>=-1e-7)continue;
    const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5)),x1=Math.min(w-1,Math.floor(Math.max(ax,bx,cx)-.5));
    const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5)),y1=Math.min(h-1,Math.floor(Math.max(ay,by,cy)-.5));
    if(x0>x1||y0>y1)continue;
    const du=acy/area,dv=-aby/area;
    for(let y=y0;y<=y1;y++){
      let u=((x0+.5-ax)*acy-(y+.5-ay)*acx)/area;
      let t=(abx*(y+.5-ay)-aby*(x0+.5-ax))/area;
      for(let x=x0,off=y*w+x0;x<=x1;x++,off++,u+=du,t+=dv){
        const k=1-u-t;
        if(u<0||t<0||k<0)continue;
        const iz=k*v[a+2]+u*v[b+2]+t*v[c+2];
        if(iz<=depth[off])continue;
        const j=4*off;
        let r=k*v[a+3]+u*v[b+3]+t*v[c+3];
        let g=k*v[a+4]+u*v[b+4]+t*v[c+4];
        let b0=k*v[a+5]+u*v[b+5]+t*v[c+5];
        if(buffer){
          const tu=(k*v[a+6]+u*v[b+6]+t*v[c+6])/iz;
          const tv=(k*v[a+7]+u*v[b+7]+t*v[c+7])/iz;
          const q=(((tu-Math.floor(tu))*tw|0)+((tv-Math.floor(tv))*th|0)*tw)*4;
          if(transparent){
            const beta=1-buffer[q+3]/255;
            data[j]*=beta;data[j+1]*=beta;data[j+2]*=beta;
            data[j+3]=255-(255-data[j+3])*beta;
            continue;
          }
          r*=buffer[q]/255;g*=buffer[q+1]/255;b0*=buffer[q+2]/255;
        }
        data[j]=r;data[j+1]=g;data[j+2]=b0;data[j+3]=255;
        depth[off]=iz;
      }
    }
  }
}

// Contacts are transparent planes in the exported model's coordinate system.
// Always draw them after opaque solids and against the same depth buffer.
export function software(canvas){
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Missing canvas');
  let image,depth,vertices=new Float32Array(0);
  const info={render:{triangles:0}};
  function setSize(w,h){
    const ratio=Math.min(1,Math.sqrt(1280000/(w*h)));
    w=Math.round(w*ratio);h=Math.round(h*ratio);
    if(image?.width===w&&image?.height===h)return;
    canvas.width=w;canvas.height=h;
    image=ctx.createImageData(w,h);depth=new Float32Array(w*h);
  }
  const render=(scene,camera)=>{
    if(!image)setSize(canvas.width,canvas.height);
    image.data.fill(0);
    depth.fill(0);
    info.render.triangles=0;
    const opaque=[],alpha=[];
    scene.updateMatrixWorld(true);
    scene.traverseVisible(mesh=>{
      if(mesh.isMesh&&mesh.material.visible)(mesh.material.transparent?alpha:opaque).push(mesh);
    });
    for(const mesh of opaque.concat(alpha)){
      const g=mesh.geometry,count=g.attributes.position.count;
      if(vertices.length<count*stride)vertices=new Float32Array(count*stride);
      const idx=g.index?.array||Uint32Array.from({length:count},(_,i)=>i);
      transform(mesh,camera,vertices,image.width,image.height);
      triangles(image,depth,vertices,idx,pixels(mesh.material.map),mesh.material.transparent);
      info.render.triangles+=idx.length/3;
    }
    ctx.putImageData(image,0,0);
  };
  return {domElement:canvas,capabilities:{getMaxAnisotropy:()=>1},info,setSize,render};
}
