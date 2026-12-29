import { h } from '../../core/dom.js';

const strokes = {
  book: 'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20 M5 9l4 1m-4 3 4 1m6-4 4-1m-4 5 4-1',
  card: 'M8 3H21V21H8Z M5 6L2 7L5 20 M14.5 7L18 12L14.5 17L11 12Z',
  storm: 'M7 17H6A5 5 0 1 1 6.5 7A6 6 0 0 1 18 9A4 4 0 1 1 19 17H17M13 10L9 16H14L11 22',
  begin: 'M2 12H21M14 5L21 12L14 19',
  back: 'M22 12H3M10 5L3 12L10 19',
  close: 'M5 5L19 19M5 19L19 5',
  sound: 'M3 9H7L12 5V19L7 15H3Z M16 9Q19 12 16 15 M19 5Q25 12 19 19',
  muted: 'M3 9H7L12 5V19L7 15H3Z M16 9L22 15M22 9L16 15',
  motion: 'M3 7H14A2.5 2.5 0 1 0 11.5 4.5 M2 12H19A2.5 2.5 0 1 0 16.5 9.5M4 17H13A2.5 2.5 0 1 1 10.5 19.5',
  still: 'M7 5V19M17 5V19',
  protect: 'M12 2L21 5V11Q20 18 12 22Q4 18 3 11V5Z M8 11L11 14L16 9',
  menu: 'M3 5H21M3 12H21M3 19H21',
  cover: 'M4 4L20 20M10 6Q16 4 22 12Q21 14 19 15M15 17Q8 20 2 12Q4 9 6 8 M10 10A3 3 0 0 0 14 14',
  link: 'M9 15L15 9M10 7L13 4A5 5 0 0 1 20 11L17 14M7 10L4 13A5 5 0 0 0 11 20L14 17',
  restore: 'M3 4V10H9M4 10A8.5 8.5 0 1 1 5 17M12 7V12L16 14',
  next: 'M9 5L16 12L9 19',
  check: 'M4 12L10 18L20 6',
  full: 'M3 9V3H9M15 3H21V9M3 15V21H9M21 15V21H15',
  archive: 'M4 3H16L21 8V21H4ZM8 3V9H16V3M8 21V14H17V21',
  sun: 'M6 12A6 6 0 1 0 18 12A6 6 0 1 0 6 12M12 1V3M12 21V23M1 12H3M21 12H23M4 4L6 6M18 18L20 20M4 20L6 18M18 6L20 4',
  moon: 'M20 15A9 9 0 0 1 9 4A9 9 0 1 0 20 15Z M16 3V9M13 6H19',
  dice: 'M3 3H21V21H3ZM7 7h.4M17 17h.4M12 12h.4M17 7h.4M7 17h.4',
  star: 'M12 1L14 9L21 12L14 14L12 23L10 14L3 12L10 9Z',
};
export function symbol(name) {
  return h('svg',{class:'cs-icon',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
    'stroke-width':name==='dice'?2:1.6,'stroke-linecap':'round','stroke-linejoin':'round',aria:{hidden:'true'}},
  h('path',{d:strokes[name]}));
}

export function compass() {
  return h('svg',{class:'cs-compass',viewBox:'0 0 100 100',stroke:'currentColor',fill:'none',aria:{hidden:'true'}},
    ...[23,31,36].map(r=>h('circle',{cx:50,cy:50,r,'stroke-width':.9})),
    ...Array.from({length:48},(_,i)=>h('path',{transform:`rotate(${i*7.5} 50 50)`,d:'M50 15V'+(i%3===0?21:17)})),
    ...[0,90,180,270].map(n=>h('g',{transform:'rotate('+n+' 50 50)'},
      h('path',{d:'M50 1L56 44L50 50L44 44Z M56 44L69 31L62 46Z'}),
      h('path',{d:'M50 1L56 44L50 50Z',fill:'currentColor'}))),
    h('circle',{cx:50,cy:50,r:6,fill:'#11252f'}),h('circle',{cx:50,cy:50,r:3,fill:'currentColor'}));
}

// The photo never moves. Independent near and far rain fields are updated only on the title screen.
export function storm(canvas) {
  const ctx=canvas.getContext('2d');
  if (!ctx) return ()=>{};
  let frame=0, prev=0, w=0, hgt=0, drops=[];
  const resize=()=>{
    const width=Math.max(1,Math.round(canvas.clientWidth)),height=Math.max(1,Math.round(canvas.clientHeight));
    if(w===width&&hgt===height)return;
    w=canvas.width=width;
    hgt=canvas.height=height;
    drops=Array.from({length:Math.min(380,Math.ceil(w*hgt/4200))},()=>{
      const z=Math.random();
      return {x:Math.random()*(w+hgt*.25),y:Math.random()*hgt,v:380+z*600,l:7+z*20,a:.035+z*z*.12};
    });
  };
  const paint=(time)=>{
    frame=requestAnimationFrame(paint);
    if (time-prev<32 || document.hidden) return;
    const dt=Math.min(.055,(time-prev)/1000);prev=time;
    ctx.clearRect(0,0,w,hgt);ctx.lineWidth=.9;
    const wind=-.23+.045*Math.sin(time*.00083);
    for(const p of drops) {
      p.x+=p.v*dt*wind;p.y+=p.v*dt;
      if(p.y>hgt+p.l || p.x<-p.l) {
        p.y=-p.l;p.x=Math.random()*(w+hgt*.25);
      }
      ctx.strokeStyle=`rgba(206,232,255,${p.a})`;
      ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+p.l*wind,p.y+p.l);ctx.stroke();
    }
  };
  const sizes=new ResizeObserver(resize);sizes.observe(canvas);resize();frame=requestAnimationFrame(paint);
  return ()=>{sizes.disconnect();cancelAnimationFrame(frame);};
}

// Procedural filtered rain and short bell-like harmonics. Private actions are always silent.
export function atmosphere(){
  let ctx,master,bed,on=false,paused=false,lobby=false;
  function sync(){
    if(!ctx)return;
    const active=on&&!paused&&!document.hidden;
    bed.gain.setTargetAtTime(active&&lobby ? .12 : 0,ctx.currentTime,.11);
    (active?ctx.resume():ctx.suspend()).catch(()=>{});
  }
  function bell(tones=[293.66,440,587.33]) {
    if(!ctx || !on || paused || document.hidden) return;
    tones.forEach((f,i)=>{
      const t=ctx.currentTime+.09*i;
      const wave=ctx.createOscillator(),gain=ctx.createGain();
      wave.frequency.value=f;gain.gain.setValueAtTime(.0001,t);
      gain.gain.exponentialRampToValueAtTime(.078/(i+1),t+.012);
      gain.gain.exponentialRampToValueAtTime(.0001,t+1.1);
      wave.connect(gain).connect(master);wave.start(t);wave.stop(t+1.2);
    });
  }
  function init() {
    ctx=new AudioContext();master=ctx.createGain();master.connect(ctx.destination);
    const len=ctx.sampleRate*5, noise=ctx.createBuffer(2,len,ctx.sampleRate);
    for (let c=0;c<2;c++) {
      const buf=noise.getChannelData(c);
      for(let i=0;i<len;i++)buf[i]=Math.random()*2-1;
    }
    const source=ctx.createBufferSource(),low=ctx.createBiquadFilter(),band=ctx.createBiquadFilter();
    low.type='lowpass';low.frequency.value=580;band.type='bandpass';band.frequency.value=3300;band.Q.value=.55;
    const hi=ctx.createGain();hi.gain.value=.24;bed=ctx.createGain();bed.gain.value=0;
    source.buffer=noise;source.loop=true;
    source.connect(low).connect(bed);source.connect(band).connect(hi).connect(bed);
    bed.connect(master);source.start();
  }
  return {
    get on(){return on;},
    toggle(){
      if (!ctx) init();
      on=!on;
      sync();
      if(on)bell();
    },
    pause(value){if(paused!==value){paused=value;sync();}},
    scene(value){if(lobby!==value){lobby=value;sync();}},
    bell, close(){if(ctx)ctx.close().catch(()=>{});}
  };
}
