/* global localArt */
// Browser-only renderer for the offline game. Its inputs are a camera, table dimensions,
// pawn locations, the community meter and a public weather image. No game state/identity API.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { software } from './software.js';

const deg=T.MathUtils.degToRad,rad=T.MathUtils.radToDeg;
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const modelPath='/assets/climate/preview/observatory.glb';
const name=i=>'Seat'+String(i+1).padStart(2,'0');

async function readModel(){
  const loader=new GLTFLoader();
  if(typeof localArt!=='function')return (await loader.loadAsync(modelPath)).scene;
  const url=localArt(modelPath);
  const raw=atob(url.slice(url.indexOf(',')+1)),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return (await loader.parseAsync(bytes.buffer,'')).scene;
}

function lightScene(renderer,scene){
  const lighting=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer);
  scene.environment=pmrem.fromScene(lighting,.035).texture;
  scene.environmentIntensity=.68;
  lighting.dispose();pmrem.dispose();
  scene.add(new T.HemisphereLight(0xdeefff,0x7c4e37,.60));
  function sun(color,strength,x,y,z){
    const light=new T.DirectionalLight(color,strength);
    light.position.set(x,y,z);scene.add(light);
    return light;
  }
  const main=sun(0xffebcf,2.39,-2.35,3.2,1.6);
  sun(0x95dffa,.72,3,1,-1);
  sun(0xffc983,.95,.3,1.45,-2.7);
  main.castShadow=true;
  const side=renderer.capabilities.maxTextureSize<2048?1024:2048;
  main.shadow.mapSize.set(side,side);
  Object.assign(main.shadow.camera,{left:-1.17,right:1.17,bottom:-1.17,top:1.17,near:.25,far:7});
  main.shadow.camera.updateProjectionMatrix();
  main.shadow.bias=-.00013;main.shadow.normalBias=.0009;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
}

// A soft contact patch beneath each base reinforces the directional shadow on small screens.
function contactShadow(){
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=Math.hypot((x+.5)/32-1,(y+.5)/32-1);
    data[(x+y*size)*4+3]=Math.round(178*Math.max(0,1-r*r)**2);
  }
  const texture=new T.DataTexture(data,size,size);
  texture.needsUpdate=true;texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearFilter;
  const plane=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({
    map:texture,transparent:true,depthWrite:false,toneMapped:false
  }));
  plane.rotation.x=-Math.PI/2;
  return plane;
}

function buildPieces(scene,model,renderer){
  const get=id=>model.getObjectByName(id);
  const seat=get(name(0)),front=get('Front'),satin=get('Graduations');
  const station=get('Station'),rose=get('CompassRose'),dial=get('Dial'),deck=get('Deck');
  const needle=get('Needle'),back=get('Back');
  const maxAnisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  model.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=true;o.receiveShadow=true;
    if(o.material.map)o.material.map.anisotropy=maxAnisotropy;
  });
  for(const drawing of [rose,satin])drawing.traverse(o=>{
    if(!o.isMesh)return;
    o.castShadow=false;
    // Keep the table graduations crisp but let the UI lettering lead.
    if(drawing===rose){
      o.material=o.material.clone();
      o.material.color.lerp(new T.Color(0x10565a),.91);
    }
  });
  const original=front.material.map;
  const open=new T.MeshBasicMaterial({map:original,toneMapped:false});
  front.material=open;
  const art=new Map();
  function card(image){
    front.visible=!!image;back.visible=!image;
    if(image===true){open.map=original;return;}
    if(!image)return;
    const src=image.currentSrc||image.src;
    if(!art.has(src)){
      const tex=new T.Texture(image);
      tex.colorSpace=T.SRGBColorSpace;tex.flipY=false;
      tex.anisotropy=maxAnisotropy;tex.needsUpdate=true;
      art.set(src,tex);
    }
    open.map=art.get(src);
  }
  const shade=contactShadow();
  function shadow(x,y){
    const s=shade.clone();
    s.scale.set(x,y,1);
    scene.add(s);
    return s;
  }
  const seats=Array.from({length:13},(_,i)=>{
    const piece=get(name(i))||seat.clone();
    if(!piece.parent){piece.name=name(i);model.add(piece);}
    return {piece,shadow:shadow(.201,.172)};
  });
  function pawns(positions,scale){
    seats.forEach(({piece,shadow},i)=>{
      const p=positions[i];
      piece.visible=shadow.visible=!!p;
      if(!p)return;
      piece.position.set(p.x,.00085,p.z);
      piece.scale.setScalar(scale);
      piece.rotation.y=.30*p.x;
      shadow.position.set(p.x,.00095,p.z);
      shadow.scale.set(.206*scale,.173*scale,1);
    });
  }
  const tableShade=shadow(2.35,1.79),deckShade=shadow(.35,.44),dialShade=shadow(.39,.29);
  function table(rx,rz,height){
    // Rotate the entire solid for portrait play. Avoid squashing the dial and pawn meshes.
    const tall=rz>rx;
    station.rotation.y=tall?Math.PI/2:0;
    station.scale.set(tall?rz:rx,height,(tall?rx:rz)/.71);
    tableShade.scale.set(2.58*rx,2.58*rz,1);
    tableShade.position.set(0,-.214*height,0);
    rose.scale.setScalar(Math.min(rx,rz)/.71);
  }
  const reset=()=>{
    table(1,.71,1);
    pawns(Array.from({length:8},(_,i)=>{
      const a=i*Math.PI/4,x=Math.sin(a),z=-Math.cos(a);
      const k=(Math.abs(x)**2.55+Math.abs(z)**2.55)**(-1/2.55);
      return {x:x*.755*k,z:z*.472*k};
    }),1);
    instrument('Deck',-.173,0,1);
    instrument('Dial',.181,-.022,1);
    reading(3);card(true);
  };
  function instrument(type,x,z,scale){
    const [node,patch,w,h]=type==='Deck'?[deck,deckShade,.375,.46]:[dial,dialShade,.40,.30];
    node.visible=patch.visible=scale>0;
    if(!node.visible)return;
    node.scale.setScalar(scale);
    node.position.set(x,.001,z);
    patch.position.set(x,.001,z);
    patch.scale.set(w*scale,h*scale,1);
  }
  function reading(value){needle.rotation.y=deg(122-61*value);}
  return {reset,table,pawns,reading,instrument,card};
}

// Camera framing follows the actual rim, shoulder, foot and back-row heights.
// The lens shift centers the projected silhouette without a CSS transform.
function cameraman(renderer,camera){
  let w,h;
  function resize(width,height,inspect){
    w=width;h=height;
    const scale=Math.min(Math.max(window.devicePixelRatio||1,inspect?1.25:1.48),2,2560/w,1800/h);
    const pw=Math.max(1,Math.round(scale*w)),ph=Math.max(1,Math.round(scale*h));
    if(renderer.domElement.width!==pw||renderer.domElement.height!==ph)renderer.setSize(pw,ph,false);
  }
  function view(rx,rz,height,azimuth,elevation,inspect=false,zoom=1){
    const a=deg(azimuth),b=deg(elevation),dist=inspect?3.05:2.70;
    camera.position.set(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)).multiplyScalar(dist);
    camera.lookAt(0,0,0);camera.updateMatrixWorld();
    camera.fov=42;camera.aspect=w/h;camera.updateProjectionMatrix();
    let xMin=Infinity,xMax=-Infinity,yMin=Infinity,yMax=-Infinity;
    const p=V();
    for(let i=0;i<120;i++){
      const x=Math.sin(i*Math.PI/60),z=-Math.cos(i*Math.PI/60);
      const norm=(Math.abs(x)**2.55+Math.abs(z)**2.55)**(-1/2.55);
      for(const [r,y] of [[1,.018],[.963,-.071],[.90,-.113],[.784,-.214],[.804,inspect?.098:.052]]){
        p.set(x*norm*rx*r,height*y,z*norm*rz*r).project(camera);
        xMin=Math.min(xMin,p.x);xMax=Math.max(xMax,p.x);
        yMin=Math.min(yMin,p.y);yMax=Math.max(yMax,p.y);
      }
    }
    const k=Math.max((xMax-xMin)/(inspect?1.79:1.962),(yMax-yMin)/(inspect?1.83:1.94))/zoom;
    camera.fov=2*rad(Math.atan(k*Math.tan(deg(21))));
    camera.updateProjectionMatrix();
    const matrix=camera.projectionMatrix;
    matrix.elements[8]=(xMax+xMin)*.5/k;
    matrix.elements[9]=(yMax+yMin)*.5/k;
    camera.projectionMatrixInverse.copy(matrix).invert();
  }
  function project(x,y,z){
    const p=V(x,y,z).project(camera);
    return {x:(1+p.x)*w/2,y:(1-p.y)*h/2};
  }
  function unproject(x,y,height){
    const p=V(x/w*2-1,1-y/h*2,0).unproject(camera);
    const origin=camera.position;
    const ray=p.sub(origin);
    return ray.multiplyScalar((height-origin.y)/ray.y).add(origin);
  }
  return {resize,view,project,unproject};
}

let pending=null,forceSoftware=false;
export function viewer(){
  if(!pending)pending=initialize();
  return pending;
}

async function initialize(){
  let canvas=document.createElement('canvas');
  let renderer,context;
  const camera=new T.PerspectiveCamera(42,1,.1,12);
  const scene=new T.Scene();
  const model=await readModel();
  if(!forceSoftware){
    try{
      context=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true});
      if(context){
        renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true,preserveDrawingBuffer:true});
        renderer.setClearColor(0x000000,0);
        renderer.toneMapping=T.NeutralToneMapping;
        renderer.toneMappingExposure=.96;
        lightScene(renderer,scene);
      }
    }catch{
      renderer?.dispose();renderer=null;context=null;
      canvas=document.createElement('canvas');
    }
  }
  if(!renderer)renderer=software(canvas);
  canvas.className='ct-surface';canvas.setAttribute('aria-hidden','true');
  scene.add(model);
  const pieces=buildPieces(scene,model,renderer);
  let lost=false;
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    lost=true;forceSoftware=true;pending=null;
    canvas.dispatchEvent(new Event('observatorylost'));
  });
  const draw=(lighting=true)=>{
    if(lost||context?.isContextLost())throw new Error('WebGL context lost');
    if(context)renderer.shadowMap.needsUpdate=lighting;
    renderer.render(scene,camera);
    canvas.dataset.triangles=String(renderer.info.render.triangles);
    canvas.dataset.lens=camera.fov.toFixed(2);
  };
  return {canvas,draw,kind:context?'webgl':'software',...cameraman(renderer,camera),...pieces};
}
