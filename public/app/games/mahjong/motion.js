/* 动效只读已确认状态。牌飞向当前桌心，牌落下的同一帧触发落点声音和金粉。
 * 页面隐藏、销毁及减少动态偏好会收回未完成的装饰，游戏进度不等待特效。 */
import { createFestival } from './festival.js';

const TAU = Math.PI * 2;
export const panFor = position => [0,.54,0,-.54][position] || 0;
export const prefersStill = () => document.hidden || document.documentElement.dataset.motion === 'reduced'
  || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createMotion(host, audio) {
  const festival=createFestival(host);
  const animations = new Set();
  const travellers = new Set();
  let canvas, ctx, frame = 0, disposed = false;
  const pulses = [];
  const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
  function play(node, frames, options, done) {
    if (!node?.animate || prefersStill() || disposed) { if (!disposed) done?.(); return; }
    const animation = node.animate(frames, options);
    animations.add(animation);
    animation.onfinish = () => {
      animations.delete(animation);
      if (node.isConnected && !disposed && !document.hidden) done?.();
    };
    animation.oncancel = () => animations.delete(animation);
    return animation;
  }
  function reset() {
    for (const anim of animations) anim.cancel();
    festival.reset();
    animations.clear();
    for (const tile of travellers) tile.remove();
    travellers.clear();
    pulses.length = 0;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    canvas?.remove();
    canvas = ctx = null;
  }
  function reduce() { if (prefersStill()) reset(); }
  const observer = new MutationObserver(reduce);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  preference.addEventListener?.('change', reduce);
  document.addEventListener('visibilitychange', reduce);

  function tick(now) {
    frame = 0;
    if (!ctx || disposed || prefersStill() || !host.isConnected) { reset(); return; }
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);
    }
    ctx.clearRect(0,0,w,h);
    for (let i = pulses.length - 1; i >= 0; i--) {
      const pulse = pulses[i];
      const dt = Math.max(0,(now - pulse.start) / 1000);
      if (dt > pulse.life) { pulses.splice(i,1); continue; }
      const { x, y, r, kind } = pulse;
      const win = kind === 'win';
      const progress = Math.min(dt / (win ? .73 : .35), 1);
      const radius = r * (.31 + .84 * (1 - (1-progress) ** 3));
      ctx.save();
      ctx.translate(x,y);
      if (progress < 1) {
        ctx.save();
        ctx.scale(1,win ? .9 : .61);
        const gradient = ctx.createRadialGradient(0,0,radius*.28,0,0,radius);
        gradient.addColorStop(0,'rgba(248,180,61,0)');
        gradient.addColorStop(.6,'rgba(248,180,61,.18)');
        gradient.addColorStop(.86,'rgba(255,209,95,.63)');
        gradient.addColorStop(1,'rgba(255,238,136,0)');
        ctx.globalAlpha=(win || kind==='land' ? 1 : .64)*(1-progress)**1.3;
        ctx.fillStyle=gradient;
        ctx.fillRect(-radius,-radius,radius*2,radius*2);
        for (let k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.arc(0,0,radius*(.896+.034*k),k*2+progress,k*2+progress+1.8);
          ctx.lineWidth= k === 1 ? 1 : .52;
          ctx.strokeStyle='#ffeabc';
          ctx.stroke();
        }
        ctx.restore();
      }
      if (win && dt < 1.1) {
        // 围绕结算卡边沿扫过的一圈细金线，不占用手牌和按钮层。
        const u=dt/1.1;
        const rim=r*(.79+.27*(1-(1-u)**3));
        ctx.save();
        ctx.globalAlpha=.8*Math.sin(u*Math.PI)**1.6;
        ctx.lineCap='round';
        ctx.rotate(-.15+.39*u);
        ctx.scale(1,.865);
        ctx.lineWidth=1.15;
        ctx.strokeStyle='#ffe3a3';
        for (let j=0; j<8; j++) {
          const a=j*TAU/8;
          ctx.beginPath();
          ctx.arc(0,0,rim,a+.05,a+.06+.62*Math.sin(u*Math.PI));
          ctx.stroke();
          ctx.save();
          ctx.rotate(a);
          ctx.translate(rim,0);
          ctx.fillStyle='#ffdf8d';
          ctx.beginPath();
          ctx.moveTo(-5,0);ctx.lineTo(0,-2.9);ctx.lineTo(8,0);ctx.lineTo(0,2.9);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }
      for (const p of pulse.dust) {
        const t = dt - p.delay;
        if (t <= 0 || t > p.life) continue;
        const k = t / p.life;
        const travel = (1 - Math.exp(-3.7*t)) / 3.7;
        const dx=p.x+p.vx*travel;
        const dy=p.y+p.vy*travel+.5*p.g*t*t;
        ctx.save();
        ctx.translate(dx,dy);
        ctx.globalAlpha=Math.min(1,k*11,2.15*(1-k)) * p.alpha;
        ctx.fillStyle=p.color;
        if (p.leaf) {
          ctx.rotate(p.spin*t+p.seed);
          ctx.scale(Math.cos(p.seed+t*6),1);
          const a = p.size;
          ctx.beginPath();
          ctx.moveTo(0,.7*a);
          ctx.bezierCurveTo(-.23*a,-.3*a,-1.2*a,.14*a,-.72*a,-.58*a);
          ctx.quadraticCurveTo(-.08*a,-1.13*a,0,-.54*a);
          ctx.quadraticCurveTo(.08*a,-1.13*a,.72*a,-.58*a);
          ctx.bezierCurveTo(1.2*a,.14*a,.23*a,-.3*a,0,.7*a);
          ctx.fill();
        } else {
          ctx.rotate(Math.atan2(p.vy,p.vx));
          ctx.beginPath();
          ctx.ellipse(0,0,p.size*(1+3*(1-k)**5),p.size*.66,0,0,TAU);
          ctx.fill();
          if (p.glint) {
            const size=(.65+.35*Math.sin(21*t+p.seed))*p.size*4;
            ctx.fillStyle='#fff6cb';
            ctx.fillRect(-size,-.46,size*2,.92);
            ctx.fillRect(-.46,-size,.92,size*2);
          }
        }
        ctx.restore();
      }
      ctx.restore();
    }
    if (pulses.length) frame = requestAnimationFrame(tick);
    else { canvas.remove(); canvas = ctx = null; }
  }

  function burst(node, kind = 'land') {
    if (prefersStill() || disposed || !node?.isConnected) return;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'mj-fx';
      canvas.setAttribute('aria-hidden','true');
      host.append(canvas);
      ctx = canvas.getContext('2d');
      if (!ctx) { canvas.remove(); canvas = null; return; }
    }
    const anchor = kind === 'win' ? node.closest('.mj-modal--result') || node : node;
    const stage = canvas.getBoundingClientRect(), b = anchor.getBoundingClientRect();
    const ratio = canvas.clientWidth / (stage.width || 1);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const x = (b.x + .5 * b.width - stage.x) * ratio;
    const y = (b.y + b.height * .5 - stage.y) * ratio;
    const win = kind === 'win', simple = kind === 'land';
    const r = win ? Math.min(w*.49,h*.45,346) : simple ? b.width * 1.49 * ratio : Math.min(108,b.width*.82*ratio);
    const colors=['#ffdf81','#ffe6a7','#f3b23f','#fffae2','#df8619'];
    const dust = [];
    const count = win ? 104 : simple ? 17 : kind === 'gang' ? 18 : 12;
    for (let j=0; j<count; j++) {
      const angle = TAU * (j+Math.random()*.88) / count;
      const dx=Math.cos(angle), dy=Math.sin(angle), speed=win ? r*(.7+Math.random()*2.2) : r*(2.15+Math.random()*2.9);
      const leaf = win && j % 4 === 0;
      const size = (.6 + Math.random() * 1.76) * (leaf ? 4.7 : 1) * Math.min(1,w/600+.27);
      dust.push({
        x: dx*r*(win ? .68 : .26), y:dy*r*(win ? .43 : .20),
        vx: dx*speed, vy: dy*speed*(win ? .9 : .64) - (win ? 160 : 76), g: win ? 508 : 410,
        life: (win ? 1.04 : simple ? .245 : .53) * (.74+Math.random()*.68),
        delay: Math.random()*(win ? .45 : .054), alpha:.55+Math.random()*.43,
        size,leaf,glint:j%6===0,spin:Math.random()*10-5,seed:angle,color:colors[j%colors.length],
      });
    }
    if (pulses.length>=6) pulses.shift();
    pulses.push({ kind, x, y, r, start:performance.now(), life:win ? 1.95 : simple ? .42 : .85, dust });
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function points(node,delta) {
    if (!delta || prefersStill() || disposed) return;
    const label=document.createElement('span');
    label.className='mj-score-pop'+(delta<0?' is-loss':'');
    label.setAttribute('aria-hidden','true');
    label.textContent=delta>0?'+'+delta:String(delta);
    node.append(label);
    travellers.add(label);
    play(label,[{opacity:0,transform:'translateY(0) scale(.85)'},
      {opacity:1,transform:'translateY(-12px) scale(1.2)',offset:.18},
      {opacity:1,transform:'translateY(-18px)',offset:.68},
      {opacity:0,transform:'translateY(-29px)'}],{duration:935},()=>{
      travellers.delete(label);label.remove();
    });
  }

  function trail(tile,frames,ms) {
    if (prefersStill() || disposed || !tile.animate) return;
    // Keep the same 3-D pose as the flying tile. Only the light under its front edge lingers.
    for(let i=0;i<2;i++){
      const ember=document.createElement('i');
      ember.className='mj-ember';
      ember.setAttribute('aria-hidden','true');
      tile.prepend(ember);
      travellers.add(ember);
      const track=frames.map(({offset,transform})=>({
        offset,transform,opacity:Math.sin(Math.PI*offset)*(.6-.34*i),
      }));
      const animation=play(ember,track,{duration:ms,delay:23+i*23,easing:'cubic-bezier(.21,.12,.55,1)'});
      if (!animation) {ember.remove();travellers.delete(ember);continue;}
      // A prompt claim can replace the entire original tile while this light is in flight.
      animation.onfinish=animation.oncancel=()=>{
        ember.remove();travellers.delete(ember);animations.delete(animation);
      };
    }
  }

  function fly(tile, origin, seat) {
    const target = tile.getBoundingClientRect();
    const piece = tile.querySelector('.mj-piece');
    const cx = target.x + target.width / 2, cy = target.y + target.height / 2;
    const x = origin.x + .5*origin.width - cx, y = origin.y + .5*origin.height - cy;
    const k = Math.min(.97, Math.max(.43, origin.width / target.width));
    const pan = panFor(seat);
    const startRot = [0,44,0,-44][seat] || 0;
    const arc = Math.min(68, .14 * Math.hypot(x,y) + 16);
    if (!prefersStill()) audio.cue('lift', pan);
    const frames=[];
    const scale=tile.offsetWidth/target.width || 1;
    for (let i = 0; i <= 12; i++) {
      const t=i/12, z=4*t*(1-t);
      const tx=x*(1-t), ty=y*(1-t)-arc*z;
      const roll = startRot * (1-t) * .45 + z * (x>0 ? -7 : 7);
      const tilt = (seat === 2 ? 17 : -14) * z;
      frames.push({
        offset:t,
        transform:'perspective(520px) translate3d('+tx*scale+'px,'+ty*scale+'px,'+z*42+'px) rotateZ('+roll+'deg) rotateX('+tilt+'deg) rotateY('+pan*38*z+'deg) scale('+(k+(1-k)*t)+')',
        // 投影在牌外移动，飞牌经过深色转盘时保持瓷面不透明。
        opacity:1,
        filter:'drop-shadow(0 '+(3+z*16)+'px '+(2+z*6)+'px rgba(0,12,7,.44))',
      });
    }
    const ms=seat ? 218 : 254;
    trail(tile,frames,ms);
    play(piece,frames,{ duration:ms, easing:'cubic-bezier(.21,.12,.55,1)' }, () => {
      audio.cue('land',pan);
      burst(tile);
      play(piece,[
        { transform:'translateY(0)' },
        { transform:'translateY(-3px) rotateX(-4deg)',offset:.31 },
        { transform:'translateY(0)' },
      ],{ duration:112, easing:'ease-out' });
    });
  }

  function deal(hand, backs) {
    audio.cue('deal');
    hand.forEach((tile,i) => play(tile.querySelector('.mj-piece'), [
      { opacity:0, transform:'translate3d(14px,-22px,6px) rotateX(53deg) rotateY(7deg)' },
      { opacity:1, transform:'translate3d(0,2px,0) rotateX(-4deg)',offset:.76 },
      { opacity:1, transform:'none' },
    ], { delay:i*25, duration:208, easing:'cubic-bezier(.18,.62,.2,1)',fill:'backwards' }));
    backs.forEach((node,i) => play(node,[
      { opacity:0,transform:'translateY(-9px) rotate(-6deg)' },{ opacity:1,transform:'none' },
    ],{ duration:220,delay:i*19,fill:'backwards' }));
  }

  // 已确认的吃碰杠才取牌。克隆的只是公开牌面，绝不从对手暗手读取牌张。
  function collect(tile, slot, kind, complete) {
    if (!tile?.isConnected || !slot?.isConnected || !tile.animate || prefersStill() || disposed) return false;
    const start=tile.getBoundingClientRect(), end=slot.getBoundingClientRect();
    const stage=host.getBoundingClientRect();
    if (!stage.width || !start.width || !end.width) return false;
    const unit=host.offsetWidth/stage.width;
    const dx=(end.x+end.width*.5-start.x-start.width*.5)*unit;
    const dy=(end.y+end.height*.5-start.y-start.height*.5)*unit;
    const arc=Math.max(20,Math.min(68,Math.hypot(dx,dy)*.185));
    const copy=tile.cloneNode(true);
    if (copy.tagName==='BUTTON') {
      copy.disabled=true;
      copy.tabIndex=-1;
      copy.removeAttribute('data-code');
      copy.className=copy.className.replace(/\bis-[\w-]+/g,'').trim();
    }
    copy.setAttribute('aria-hidden','true');
    copy.classList.add('mj-claim-flight');
    copy.style.setProperty('--tile-w',start.width*unit+'px');
    copy.style.setProperty('--tile-h',start.height*unit+'px');
    copy.style.left=(start.x-stage.x)*unit+'px';
    copy.style.top=(start.y-stage.y)*unit+'px';
    host.append(copy);
    travellers.add(copy);
    const frames=[];
    const turn=dx > 0 ? 1 : -1;
    for (let i=0;i<=16;i++) {
      const t=i/16, z=4*t*(1-t);
      const x=t*dx + turn*z*Math.min(37,arc*.59);
      const y=t*dy - arc*z;
      const k=1+.08*z+(end.width/start.width-1)*t*t;
      frames.push({
        offset:t,opacity:1,
        transform:'perspective(540px) translate3d('+x+'px,'+y+'px,'+z*54+'px) rotateZ('+(turn*z*14)+'deg) rotateX('+(-z*17)+'deg) rotateY('+(turn*23*z)+'deg) scale('+k+')',
      });
    }
    const finish=()=>{
      copy.remove();
      travellers.delete(copy);
      if (slot.isConnected) complete();
    };
    const duration=kind==='gang' ? 282 : 238;
    // 同一张牌只显示一次。取消动画时原位置自动恢复，不写行内样式。
    play(slot,[{opacity:0},{opacity:0}],{duration});
    play(copy,frames,{duration,easing:'cubic-bezier(.24,.04,.46,1)'},finish);
    return true;
  }

  function settleMeld(tiles, kind) {
    // 只动新副露中的牌，牌名、牌桌和点击区保持不动。
    tiles.forEach((tile,i)=>{
      const lift=kind==='peng' ? `translate(${(i-1)*23}%, -6%)`
        : kind==='gang' ? 'translateY(-24%)' : 'translate(-8%, -16%)';
      play(tile,[
        {transform:'none',easing:'ease-out'},
        {transform:lift,offset:.26,easing:'ease-in'},
        {transform:'translateY(2%)',offset:.76,easing:'ease-out'},
        {transform:'none'},
      ],{duration:kind==='gang'?206:168,delay:kind==='chi'?i*38:0});
    });
  }

  function salute(node, kind, pan = 0, from) {
    if (!node || disposed) return;
    audio.cue(kind==='win' && node.tagName==='H2'?'finale':kind,pan);
    if (!prefersStill()) festival.announce(node,kind);
    const tiles=[...node.querySelectorAll('.mj-tile')];
    const slot=kind==='chi' ? tiles.find(tile=>tile.dataset.tile===from?.dataset.tile)
      : kind==='peng' ? tiles[1] : tiles.at(-1);
    const accent=()=>{
      if (kind !== 'drawGame') burst(node,kind);
      if (kind!=='drawGame' && kind!=='win') {
        audio.cue('settle',pan);
        settleMeld(tiles,kind);
        return;
      }
      const scale=kind === 'win' ? 1.14 : 1.12;
      play(node, [
        { transform:'scale(.88)',opacity:.65 },
        { transform:'scale('+scale+')',opacity:1,offset:.42 },
        { transform:'scale(1)',opacity:1 },
      ],{duration:kind === 'win' ? 475 : 316,easing:'cubic-bezier(.18,.65,.32,1)'});
    };
    if (!collect(from,slot,kind,accent)) accent();
  }
  return { play, points, fly, deal, salute, burst, reset,
    dispose() {
      disposed=true;
      reset();
      observer.disconnect();
      preference.removeEventListener?.('change',reduce);
      document.removeEventListener('visibilitychange',reduce);
    },
  };
}
