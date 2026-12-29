import { h } from '../../../core/dom.js';
import { box, txt, button } from '../library.js';
import { viewer } from './webgl.js';
import { point, power } from './geometry.js';
import { fitFace, arrange as flat } from './surface.js';

const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const presets=['斜视','低视角','俯视'];
const settings={public:0,private:0};

// Sample the ellipse in world space, but allocate walking distances in the projected view.
// Otherwise the distant pawns can have much less than a finger's width between them.
export function positions(project,ax,az,n,offset=0){
  const samples=[],sum=[0],steps=360;
  for(let j=0;j<=steps;j++){
    const [x,z]=point(ax,az,Math.PI*2*j/steps);
    const p=project(x,0,z+offset);
    samples.push(p);
    if(j)sum[j]=sum[j-1]+Math.hypot(p.x-samples[j-1].x,p.y-samples[j-1].y);
  }
  let k=1;
  return Array.from({length:n},(_,i)=>{
    const length=i*sum[steps]/n;
    while(k<steps&&length>sum[k])k++;
    const t=k-1+(length-sum[k-1])/(sum[k]-sum[k-1]);
    const [x,z]=point(ax,az,Math.PI*2*t/steps);
    const p=project(x,0,z+offset);
    return {x,z:z+offset,u:p.x,v:p.y};
  });
}

// The enamel number sits just in front of its own brass foot. Project the foot
// profile from the model instead of guessing a fixed label offset from its origin.
function numberedSeats(v,stage,rx,rz,ax,az,count,scale,size,tall){
  const h=Math.max(16,size*.304),gap=clamp(size*.052,2,6);
  const width=Math.max(25,size*.52),wide=Math.max(45,size*.84);
  const sx=rx*(tall?.797:.847),sz=rz*(tall?.847:.797);
  const centre=v.project(0,0,0).x;
  const edge=v.project(0,0,sz).y-Math.max(2,gap);
  const brass=.00085+.004*scale;
  const front=Math.min(az,v.unproject(centre,edge-h-gap,brass).z-.058*scale);
  const seats=positions(v.project,ax,(az+front)/2,count,(front-az)/2);
  stage.style.setProperty('--plate-h',h+'px');
  stage.style.setProperty('--plate-w',width+'px');
  stage.style.setProperty('--plate-out',wide+'px');
  for(const a of seats){
    const project=(radius,y)=>v.project(0,.00085+scale*y,a.z+scale*radius).y;
    let bottom,px;
    // Move along the radius, so neighbouring pawns retain their separation
    // at the near end of a portrait table. Leave room for a departure notice.
    for(let pass=0;pass<5;pass++){
      const base=Math.max(project(.058,.004),project(.056,.002),project(.049,.0008));
      bottom=base+gap+h;
      px=v.project(1,brass,a.z).x-centre;
      const corner=v.unproject(centre+Math.abs(a.x)*px+wide/2+2,bottom,0);
      const norm=(Math.abs(corner.x/sx)**power+Math.abs(corner.z/sz)**power)**(1/power);
      if(norm<=1||pass===4)break;
      const ratio=1/(1+(norm-1)*1.24);
      a.x*=ratio;a.z*=ratio;
    }
    const top=Math.min(project(0,.098),project(-.028,.086),project(-.04,.058));
    a.u=centre+a.x*px;
    a.v=(top+bottom)/2;
    a.width=Math.max(width,px*scale*.12);
    a.height=bottom-top;
    a.plate={width:wide,height:h};
  }
  return seats;
}

function touching(seats){
  return seats.some((p,i)=>{
    const q=seats[(i+1)%seats.length];
    return Math.abs(p.u-q.u)<(p.width+q.width)/2+1&&Math.abs(p.v-q.v)<(p.height+q.height)/2+1;
  });
}

function setPieces(v,stage,nodes,host,index,reserved){
  const w=stage.clientWidth,h=stage.clientHeight,ratio=w/h;
  const tall=ratio<.86,short=Math.min(w,h);
  const wide=short>330?[35,26,54]:host?[35,29,49]:[35,31,44];
  const stops=tall?[56,host?41:44,77]:ratio>1.85?wide:[39,host?27:30,58];
  const elevation=stops[index];
  // Preserve the three-dimensional proportions when switching camera presets.
  const angle=stops[0]*Math.PI/180;
  const depth=(1/ratio)/(Math.sin(angle)+.078*Math.cos(angle));
  const rx=Math.min(1,1/depth),rz=Math.min(1,depth),height=Math.min(rx,rz)*1.19;
  v.resize(w,h,false);
  v.table(rx,rz,height);
  v.view(rx,rz,height,0,elevation);
  const ax=rx*(tall?.722:.749),az=rz*(tall?.777:.74);
  let anchors=positions(v.project,ax,az,nodes.length);
  let size=host?clamp(short*.174,46,106):clamp(short*(ratio>=.86&&ratio<1.65?.132:.157),32,134);
  for(let i=0;i<anchors.length;i++){
    const a=anchors[i];
    for(let j=0;j<i;j++){
      const b=anchors[j];
      size=Math.min(size,Math.max(Math.abs(a.u-b.u),Math.abs(a.v-b.v))*.95);
    }
  }
  size=Math.max(host?44:28,size);
  const pixels=v.project(1,0,0).x-v.project(0,0,0).x;
  const fraction=host?.58:short<360?(index===1?.52:.565):.64;
  let scale=size*fraction/(.116*pixels);
  if(!host){
    for(let i=0;i<6;i++){
      anchors=numberedSeats(v,stage,rx,rz,ax,az,nodes.length,scale,size,tall);
      if(!touching(anchors)||i===5)break;
      size*=.94;scale*=.94;
    }
  }
  const cx=w/2;
  const cy=host?(v.project(0,0,-az).y+v.project(0,0,az).y)/2:
    (Math.min(...anchors.map(a=>a.v+a.height/2))+Math.max(...anchors.map(a=>a.v-a.height/2)))/2;
  const seats=anchors.map(({u,v,width,height,plate},i)=>({
    x:u-cx,y:v-cy,width,height,
    plate:reserved?.has(i+1)||nodes[i].classList.contains('ct-departed')?plate:null
  }));
  v.pawns(anchors,scale);
  stage.classList.toggle('ct-tall',tall);
  stage.classList.toggle('ct-shallow',!host&&ratio>=1.65&&(index===1||h<=320));
  stage.classList.toggle('ct-low',index===1);
  stage.classList.toggle('ct-compact',host&&size<76);
  stage.style.setProperty('--piece',size+'px');
  stage.style.setProperty('--mid',cy+'px');
  for(const [i,node] of nodes.entries()){
    node.style.left=anchors[i].u+'px';
    node.style.top=anchors[i].v+'px';
    if(!host){
      node.style.setProperty('--group-w',anchors[i].width+'px');
      node.style.setProperty('--group-h',anchors[i].height+'px');
    }
  }
  const metrics={w,h,cx,cy,size,seats,short};
  stage.classList.remove('ct-tight');
  const fit=fitFace(stage,metrics,host);
  if(fit<1){
    stage.classList.add('ct-tight');
    fitFace(stage,metrics,host);
  }
}

// Measure only the reserved slots, after the browser has laid out the actual Chinese fonts.
// Cast the slot centres into the scene. At every camera angle the solid stands on the cloth.
function fitInstrument(v,stage,type,selector,width,height){
  const target=stage.querySelector(selector);
  if(!target?.offsetWidth)return v.instrument(type,0,0,0);
  const box=target.getBoundingClientRect(),bounds=stage.getBoundingClientRect();
  const x=box.x-bounds.x+box.width/2,y=box.y-bounds.y+box.height/2;
  let scale=1,q;
  for(let i=0;i<3;i++){
    q=v.unproject(x,y,height*scale);
    const span=v.project(q.x+width,q.y,q.z).x-v.project(q.x,q.y,q.z).x;
    scale=box.width/span;
  }
  v.instrument(type,q.x,q.z,scale);
}

// On a narrow screen the private table starts collapsed. Prepare its shared model anyway,
// so the first projection can go directly from the curtain to the complete public table.
export async function prepareTable(){
  try{await viewer();}catch{/* attach handles an unavailable renderer with the compatibility view. */}
}

function attach(stage,placeholder,onDraw,onFail){
  let busy=false,observer,last='',release,mounted=null;
  const clean=()=>{
    mounted=null;
    observer?.disconnect();
    release?.();
  };
  function reset(){
    if(!stage.isConnected){clean();return;}
    const w=stage.clientWidth,h=stage.clientHeight;
    if(w<=0||h<=0||busy)return;
    const bounds=w+'x'+h;
    if(last===bounds)return;
    last=bounds;
    update();
  }
  async function update(){
    if(busy||!stage.isConnected)return;
    busy=true;
    try{
      // Commit a prepared scene and its DOM in the same paint. A mounted view
      // keeps the camera, lighting, canvas and context through scene changes.
      if(mounted){onDraw(mounted);return;}
      const [v]=await Promise.all([viewer(),document.fonts.ready,
        stage.querySelector('.ct-card img')?.decode()]);
      if(!stage.isConnected){clean();return;}
      if(!v)throw new Error('WebGL unavailable');
      stage.classList.add('ct-3d');
      const fail=()=>{
        mounted=null;
        release?.();
        if(stage.isConnected){
          stage.dataset.render='loading';
          if(stage.contains(v.canvas))v.canvas.replaceWith(placeholder);
          requestAnimationFrame(update);
        }
      };
      if(!stage.contains(v.canvas)){
        placeholder.replaceWith(v.canvas);
        v.canvas.addEventListener('observatorylost',fail,{once:true});
        release=()=>{
          v.canvas.removeEventListener('observatorylost',fail);
          if(!stage.isConnected&&stage.contains(v.canvas))v.canvas.remove();
        };
      }
      mounted=v;
      onDraw(v);
      stage.dataset.render=v.kind;
    }catch{
      clean();
      if(!stage.isConnected)return;
      stage.classList.remove('ct-3d');
      const surface=stage.querySelector('.ct-surface');
      if(surface!==placeholder)surface?.replaceWith(placeholder);
      onFail();
    }finally{busy=false;}
  }
  stage.dataset.render='loading';
  requestAnimationFrame(()=>{
    if(!stage.isConnected)return;
    if(!stage.clientWidth&&stage.classList.contains('ct-privateStage'))void prepareTable();
    observer=new ResizeObserver(reset);
    observer.observe(stage);
    reset();
  });
  return update;
}

export function arrange(stage,canvas,nodes,host,value,reserved){
  const mode=host?'private':'public';
  let fallback;
  const angle=button(presets[settings[mode]],()=>{
    settings[mode]=(settings[mode]+1)%presets.length;
    angle.textContent=presets[settings[mode]];
    angle.setAttribute('aria-description','当前为'+angle.textContent);
    update();
  },'ct-angle cs-glass','',{allowRepeat:true,title:'切换牌桌视角',
    aria:{label:'切换牌桌视角',description:'当前为'+presets[settings[mode]]}});
  const update=attach(stage,canvas,v=>{
    setPieces(v,stage,nodes,host,settings[mode],reserved);
    fitInstrument(v,stage,'Deck','.ct-card',.210,.084);
    fitInstrument(v,stage,'Dial','.ct-meter',.262,.082);
    v.reading(value);
    v.card(stage.querySelector('.ct-card img'));
    v.draw();
  },()=>{
    angle.replaceWith(txt('span','兼容视图','ct-compat'));
    fallback=flat(stage,canvas,nodes,host);
  });
  return {angle,refresh(next){
    value=next;
    if(fallback)fallback();else update();
  }};
}

export function inspectModel(back){
  const canvas=h('canvas',{class:'ct-surface',aria:{hidden:'true'}});
  const stage=h('div',{class:'ct-stage ct-inspection',tabIndex:0,role:'group',
    aria:{label:'三维观测桌，拖动或使用方向键旋转，双指或加减键缩放'}},canvas);
  let yaw=24,elevation=33,zoom=1,drag=null,last=null,tick=0;
  const info=txt('span','拖动旋转 · 滚轮缩放','ct-orbitTip');
  const draw=attach(stage,canvas,v=>{
    if(last!==v){
      v.reset();
      if(!last&&stage.clientWidth<stage.clientHeight*.82){yaw=69;elevation=44;}
    }
    v.resize(stage.clientWidth,stage.clientHeight,true);
    v.view(1,.71,1,yaw,elevation,true,zoom);
    v.draw(last!==v);
    last=v;
  },()=>{
    stage.dataset.render='compatibility';
    stage.replaceChildren(box('ct-noGL',txt('strong','此浏览器无法显示实时三维模型'),
      txt('p','加载三维文件失败。请查看随附的透视图与 GLB 模型。')));
    controls.hidden=true;info.hidden=true;
  });
  const aim=(x,y,z)=>{
    yaw=x%360;elevation=clamp(y,9,86);zoom=clamp(z,.72,2.75);
    if(!tick)tick=requestAnimationFrame(()=>{tick=0;draw();});
  };
  const preset=(text,fn,label=text)=>button(text,fn,'cs-glass','',{allowRepeat:true,aria:{label}});
  const controls=box('ct-orbitControls',
    preset('侧视',()=>aim(12,12,1)),preset('俯视',()=>aim(0,80,1)),
    preset('−',()=>aim(yaw,elevation,zoom/1.18),'缩小模型'),
    preset('＋',()=>aim(yaw,elevation,zoom*1.18),'放大模型'),
    preset('复位',()=>stage.clientWidth<stage.clientHeight*.82?aim(69,44,1):aim(24,33,1)));
  const pointers=new Map();
  function measure(){
    const [a,b]=pointers.values();
    if(!a)return null;
    if(!b)return {x:a.x,y:a.y,d:0};
    return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
  }
  function anchor(){drag={...measure(),yaw,elevation,zoom};}
  stage.addEventListener('pointerdown',e=>{
    if(e.button!==0||pointers.size>=2)return;
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    anchor();
  });
  stage.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const p=measure();
    const k=195/stage.clientWidth;
    aim(drag.yaw-(p.x-drag.x)*k,drag.elevation+(p.y-drag.y)*k,drag.d?drag.zoom*p.d/drag.d:zoom);
  });
  stage.addEventListener('lostpointercapture',e=>{pointers.delete(e.pointerId);anchor();});
  stage.addEventListener('wheel',e=>{
    if(e.ctrlKey)return;
    e.preventDefault();aim(yaw,elevation,zoom*Math.exp(-clamp(e.deltaY,-180,180)*.0015));
  },{passive:false});
  stage.addEventListener('keydown',e=>{
    const move={ArrowUp:[0,6,1],ArrowDown:[0,-6,1],ArrowLeft:[-13,0,1],ArrowRight:[13,0,1],
      '+':[0,0,1.18],'=':[0,0,1.18],'-':[0,0,1/1.18]}[e.key];
    if(move){e.preventDefault();aim(yaw+move[0],elevation+move[1],zoom*move[2]);}
  });
  const head=box('ct-top',box('ct-title',txt('span','天文台观测桌'),txt('small','3D 模型')),info,
    button('返回牌桌',back,'cs-glass','back'));
  const node=box('cs-public ct-public cs-alt ct-inspector',head,
    box('ct-bed',stage,txt('span','拖动旋转 · 双指缩放','ct-touchTip')),box('ct-bottom',controls));
  requestAnimationFrame(()=>{if(stage.isConnected)stage.focus({preventScroll:true});});
  return node;
}
