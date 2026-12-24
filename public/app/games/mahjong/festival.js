/* 吃、碰、杠各自有独立的运笔、发力方向和余辉。每次只绘制字周围的有限区域。 */
const TAU=2*Math.PI;
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>1-(1-clamp(t))**3;
const ink = {
  chi:  ['吃','#06464a','#22d4ac','#76ffe0'],
  peng: ['碰','#662e10','#ec9d20','#ffe77f'],
  gang: ['杠','#690f16','#ed441f','#ffcb57'],
  win:  ['和','#8d1b10','#ee9328','#fff3b5'],
};

function halo(c,x,y,r,color,power) {
  const gradient=c.createRadialGradient(x,y,0,x,y,r);
  gradient.addColorStop(0,color);
  gradient.addColorStop(.3,color+'94');
  gradient.addColorStop(1,color+'00');
  c.save();
  c.globalAlpha*=clamp(power);
  c.fillStyle=gradient;
  c.fillRect(x-r,y-r,r*2,r*2);
  c.restore();
}

// Brush hairs advance with the tip. A fixed outline keeps the edge from shimmering.
function stroke(c,t,col,side) {
  c.save();
  c.scale(side,side);
  c.rotate(-.21);
  const p=ease(t*4.25);
  c.beginPath();
  c.rect(-209,-97,p*418,194);
  c.clip();
  const grad=c.createLinearGradient(-192,0,181,0);
  [col[1]+'00',col[1]+'cf',col[1],col[1]+'f1',col[1]+'00'].forEach((u,i)=>grad.addColorStop(i/4,u));
  c.fillStyle=grad;
  c.beginPath();
  c.moveTo(-184,-22);
  c.bezierCurveTo(-161,-42,-51,-70,125,-35);
  c.lineTo(99,-33);
  c.lineTo(174,-9);
  c.lineTo(148,-9);
  c.lineTo(203,14);
  c.bezierCurveTo(86,3,-61,26,-162,6);
  c.lineTo(-126,5);
  c.closePath();
  c.fill();
  for(let i=0;i<23;i++){
    const y=-52+Math.sin(i*1.72)*8;
    c.lineWidth=i%4===0?1:1.2+(i%4);
    c.strokeStyle=i%4===0?col[3]+'86':grad;
    c.beginPath();
    c.moveTo(-164+32*Math.cos(i*3.7),y+6*Math.sin(i*3.1));
    c.quadraticCurveTo(-82,y-19,135+Math.sin(i)*44,y+20+(i%6)*2);
    c.stroke();
  }
  c.restore();
}

// A tapered bright edge above a broad band of reflected colour, drawn in the same path space.
function ribbon(c,t,col,side,kind) {
  const chi=kind==='chi', gang=kind==='gang';
  c.save();
  c.scale(side,side);
  if (kind==='peng') c.translate(-60*(1-clamp(t/.19))**2,0);
  c.rotate(chi ? -.56+ease(t)*.87 : gang ? -.35 : -.03);
  c.scale(.57+ease(t*4)*.47,.72+ease(t*3)*.34);
  const curve=new Path2D(chi ?
    'M -198 16 C -203 -80 -90 -90 -57 -82 C -132 -68 -192 -4 -70 45 C -12 69 96 60 139 29 C 100 83 -186 130 -198 16 Z' :
    gang ? 'M -216 51 Q -149 7 -102 -3 L -153 9 L -55 -59 L -67 -39 L 96 -82 Q -2 -48 -52 -13 L -98 5 L -76 -1 Z' :
      'M -267 9 Q -157 -42 -83 -54 L -101 -40 Q -22 -54 60 -33 L -16 -19 Q -179 -43 -267 9 Z');
  const g=c.createLinearGradient(-182,-72,121,65);
  g.addColorStop(0,col[3]+'08');g.addColorStop(.4,col[2]);g.addColorStop(.68,col[3]);g.addColorStop(1,col[3]+'00');
  c.fillStyle=g;
  c.fill(curve);
  c.lineWidth=1.1;
  c.strokeStyle=g;
  c.stroke(curve);
  c.lineCap='round';
  for(let i=0;i<4;i++) {
    c.lineWidth=i===0?2:.72;
    c.strokeStyle=i%2 ? col[3]+'a9' : '#fffbdc';
    c.beginPath();
    if (chi) c.ellipse(0,0,208+i*6,88+i*6,0,2.54-t*1.2+i*.15,3.64+t*.72+i*.26);
    else {
      const end=(gang ? 208 : 252)-i*14;
      c.moveTo(-end,25+i*6);
      c.quadraticCurveTo(-156-i*7,-32+i*3,18,-54+i*24);
    }
    c.stroke();
  }
  c.restore();
}

function electricity(c,t,paths) {
  const flash=clamp((t-.11)*16)*clamp(1-(t-.18)*3.8);
  if (!flash) return;
  c.save();c.globalAlpha*=flash;
  c.scale(.6+.41*ease(t*6),.6+.41*ease(t*6));
  for (const path of paths) {
    for (const [w,col] of [[8,'#ff491c46'],[4,'#ff7d24a1'],[1.35,'#fff6db']]){
      c.lineWidth=w;c.strokeStyle=col;c.stroke(path);
    }
  }
  c.restore();
}

function lightning() {
  return Array.from({length:4},(_,i)=>{
    const path=new Path2D();
    const a=i*TAU/4+.57, x=Math.cos(a)*219,y=Math.sin(a)*116;
    path.moveTo(0,0);
    for(let j=1;j<11;j++) {
      const t=j/10,dx=x*t+(Math.random()-.5)*45,dy=y*t+(Math.random()-.5)*26;
      path.lineTo(dx,dy);
      if (j%4===1) {
        path.lineTo(dx+.09*x,dy+12);
        path.lineTo(dx+.23*x,dy+3);
        path.moveTo(dx,dy);
      }
    }
    return path;
  });
}

function glints(c,pieces,t,col) {
  c.save();
  for(const p of pieces) {
    const dt=t-p.delay;
    if (dt<=0 || dt>=p.life) continue;
    const speed=(1-Math.exp(-3.7*dt))*.27;
    const x=p.x+p.vx*speed,y=p.y+p.vy*speed+dt*dt*116;
    c.save(); c.translate(x,y);
    c.globalAlpha*=Math.min(1,dt*18,4*(1-dt/p.life));
    c.rotate(p.spin*dt+.23);
    c.fillStyle=p.gold?'#fff4ba':col[3];
    if (p.fine) {
      c.scale(p.s*.43,p.s*.7);
      c.beginPath();
      c.moveTo(-5,0);c.quadraticCurveTo(0,-.5,0,-7);c.quadraticCurveTo(.5,0,5,0);
      c.quadraticCurveTo(.5,.5,0,7);c.quadraticCurveTo(0,.5,-5,0);c.fill();
    } else {
      c.rotate(p.a);c.fillRect(-p.s,-p.s*.22,p.s*(1.8+ease(1-6*dt)*4),p.s*.66);
    }
    c.restore();
  }
  c.restore();
}

function calligraphy(c,t,col,kind) {
  c.save();
  // 主字在鼓点落下时收住，留出读字时间。
  const hit=clamp(t/.19);
  const rebound=1-ease((t-.19)/.16);
  if (kind==='chi') {
    c.translate(-45*(1-ease(hit)),0);
    c.scale(.82+.18*ease(hit),.82+.18*ease(hit));
  } else if (kind==='peng') {
    c.scale(1+.32*(1-hit)-.08*rebound,1+.12*(1-hit)+.04*rebound);
  } else if (kind==='gang') {
    c.translate(0,-57*(1-hit*hit));
    const press=Math.sin(Math.PI*clamp((t-.16)/.12));
    c.scale(1+.05*press,1-.09*press);
  } else {
    const k=t<.19?1.82-.91*ease(t/.19):.91+.09*ease((t-.19)/.16);
    c.scale(k,k);
    c.rotate(-.12+.13*ease(t*4));
  }
  c.textAlign='center'; c.textBaseline='middle';
  c.font='158px "Qixia Brush","STKaiti","KaiTi","SimSun",serif';
  const metrics=c.measureText(col[0]);
  const baseline=(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)*.5-2;
  const g=c.createLinearGradient(0,-75,28,78);
  [ [0,'#fffbd8'],[.18,'#ffe68f'],[.42,'#fffed9'],[.65,'#ffc969'],[.88,'#eb8d1f'],[1,'#fff4be'] ]
    .forEach(([p,v])=>g.addColorStop(p,v));
  c.lineJoin='round';
  c.shadowColor='#160b02c9'; c.shadowOffsetY=5;c.shadowBlur=10;
  c.lineWidth=6;c.strokeStyle=col[1];c.strokeText(col[0],0,baseline+2);
  c.shadowColor='transparent';c.lineWidth=2;c.strokeStyle='#762903';c.strokeText(col[0],0,baseline+1);
  c.lineWidth=1.5;c.strokeStyle='#fff9cf';c.strokeText(col[0],0,baseline-1);
  c.fillStyle=g;c.fillText(col[0],0,baseline);
  c.restore();
}

export function createFestival(host) {
  let frame=0, canvas;
  function reset() {
    if (frame) cancelAnimationFrame(frame);
    frame=0;
    canvas?.remove();
    canvas=null;
  }
  function announce(target, kind) {
    const col=ink[kind];
    if (!col || !target?.isConnected || target.tagName==='H2') return;
    const root=host.getBoundingClientRect();
    const felt=host.querySelector('.mj-table__felt')?.getBoundingClientRect();
    if (!felt?.width || !root.width) return;
    const b=target.getBoundingClientRect();
    const unit=host.offsetWidth/root.width;
    const width=Math.min(kind==='win'?580:510,felt.width*unit*.91,felt.height*unit*1.33);
    const height=width*.55;
    if (width<135) return;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    const x=(b.left+b.width/2-felt.left)*.41+felt.width*.5*.59;
    const y=(b.top+b.height/2-felt.top)*.47+felt.height*.5*.53;
    reset();
    canvas=document.createElement('canvas');
    const c=canvas.getContext('2d');
    if (!c) {reset();return;}
    canvas.setAttribute('aria-hidden','true');
    canvas.className='mj-call';
    canvas.dataset.kind=kind;
    canvas.width=Math.ceil(width*ratio);canvas.height=Math.ceil(height*ratio);
    canvas.style.width=width+'px';canvas.style.height=height+'px';
    canvas.style.left=Math.max(0,(felt.left-root.left+x)*unit-width/2)+'px';
    canvas.style.top=((felt.top-root.top+y)*unit-height/2)+'px';
    if (parseFloat(canvas.style.left)+width>host.offsetWidth) canvas.style.left=(host.offsetWidth-width)+'px';
    host.append(canvas);
    const arcs=kind==='gang'?lightning():null;
    const pieces=Array.from({length:kind==='win'?56:kind==='gang'?30:18},(_,i)=>{
      const a=Math.random()*TAU,d=Math.random()*410+200;
      const x=Math.cos(a),y=Math.sin(a)*.59;
      return {a,x:x*52,y:y*40,vx:x*d,vy:y*d-55,s:1+Math.random()*2.4,spin:(Math.random()-.5)*5,
        delay:Math.random()*.24,life:.32+Math.random()*.42,fine:i%8===0,gold:i%2===0};
    });
    const length=kind==='gang'?790:kind==='win'?1180:kind==='peng'?710:680;
    const start=performance.now();
    const tick=now=>{
      const t=clamp((now-start)/length);
      if (t>=1 || !canvas?.isConnected) {reset();return;}
      c.clearRect(0,0,canvas.width,canvas.height);
      c.save();
      c.translate(canvas.width*.5,canvas.height*(kind==='win' ? .57-.15*t*t : .51-.06*t*t));
      c.scale(canvas.width/590,canvas.width/590);
      c.globalAlpha=clamp(17*t)*clamp((1-t)*3.8);
      halo(c,0,0,144,col[2],.78);
      stroke(c,t,col,1);
      stroke(c,t,col,-1);
      ribbon(c,t,col,1,kind);
      ribbon(c,t,col,-1,kind);
      if (arcs) electricity(c,t,arcs);
      if (kind==='peng') {
        const shift=202*(1-clamp(t/.19))**2;
        for (const d of [-1,1]) halo(c,d*shift,0,65,col[3],1-t*1.83);
      }
      calligraphy(c,t,col,kind);
      glints(c,pieces,t,col);
      const q=ease((t-.12)*1.68);
      if (q>0 && q<1) halo(c,-116+q*232,-21,35,'#fff8d1',Math.sin(Math.PI*q)*.97);
      c.restore();
      frame=requestAnimationFrame(tick);
    };
    frame=requestAnimationFrame(tick);
  }
  return {announce,reset};
}
