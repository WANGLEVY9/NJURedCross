import { layout } from './geometry.js';

// Keep numbers, names and the card clear of the dial when a long ballot wraps.
// Measure the actual font on this device. Scaling the centre never changes the hit areas.
export function fitFace(container,g,privateDesk){
  const core=container.querySelector(privateDesk?'.ct-privateCore':'.ct-core');
  core.style.removeProperty('--fit');
  core.style.removeProperty('--shift');
  const rect=container.getBoundingClientRect();
  const targets=privateDesk?':scope > *':'.ct-card,.ct-when,h2,.ct-instrument,.ct-result';
  const boxes=[...core.querySelectorAll(targets)].map(el=>{
    const r=el.getBoundingClientRect();
    return {l:r.left-rect.left-g.cx,t:r.top-rect.top-g.cy,r:r.right-rect.left-g.cx,b:r.bottom-rect.top-g.cy};
  });
  const pad=Math.min(5,g.short*.009);
  const bounds=g.seats.flatMap(p=>{
    const x=(p.width||g.size)*.50+pad,y=(p.height||g.size)*.50+pad;
    const body={l:p.x-x,r:p.x+x,t:p.y-y,b:p.y+y};
    if(!p.plate||p.plate.width<=p.width)return [body];
    const span=p.plate.width*.5+pad;
    return [body,{l:p.x-span,r:p.x+span,t:body.b-p.plate.height-2*pad,b:body.b}];
  });
  const space=g.seats[0]?.height?Math.min(g.short*.09,40):0;
  for(let i=100;i>=48;i--){
    const scale=i/100;
    // Use free space between the rows before reducing the type. For each
    // horizontally aligned pair, remove offsets that would cover a piece.
    let slots=[[-space,space]];
    for(const r of boxes)for(const p of bounds){
      if(!slots.length||p.r<=r.l*scale||p.l>=r.r*scale)continue;
      const low=p.t-r.b*scale,high=p.b-r.t*scale;
      slots=slots.flatMap(([a,b])=>{
        if(low>=b||high<=a)return [[a,b]];
        if(low<a&&high>b)return [];
        const rest=[];
        if(a<=low)rest.push([a,low]);
        if(b>=high)rest.push([high,b]);
        return rest;
      });
    }
    if(slots.length){
      const y=slots.map(([a,b])=>Math.max(a,Math.min(0,b))).sort((a,b)=>Math.abs(a)-Math.abs(b))[0];
      if(y)core.style.setProperty('--shift',y+'px');
      core.style.setProperty('--fit',String(scale));return scale;
    }
  }
  core.style.setProperty('--fit','.48');
  return .48;
}

// Text-only rescue for a missing or corrupt model. No WebGL is required for the usual software path.
export function arrange(container,canvas,nodes,privateDesk){
  canvas.remove();
  let observer,lastW=0,lastH=0;
  function resize(){
    if(!container.isConnected){observer?.disconnect();return;}
    const w=container.clientWidth,h=container.clientHeight;
    if(!w||!h||(w===lastW&&h===lastH))return;
    lastW=w;lastH=h;
    const g=layout(w,h,nodes.length,privateDesk);
    const {cx,cy,size,seats}=g;
    container.classList.toggle('ct-tall',g.tall);
    container.classList.toggle('ct-compact',privateDesk&&size<76);
    container.style.setProperty('--piece',size+'px');
    for(const [i,el] of nodes.entries()){
      el.style.left=(cx+seats[i].x)+'px';
      el.style.top=(cy+seats[i].y)+'px';
    }
    fitFace(container,g,privateDesk);
    container.dataset.render='compatibility';
  }
  requestAnimationFrame(()=>{
    if(!container.isConnected)return;
    observer=new ResizeObserver(resize);observer.observe(container);resize();
  });
  return ()=>{lastW=0;resize();};
}
