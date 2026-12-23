/* 牌桌按席位和牌张复用节点。只对确认落下的牌做一次位移动画。 */
import { h } from '../../core/dom.js';
import { tileLabel, tileSuit } from './data.js';
import { face, portrait } from './scenery.js';
import { actorSeat } from './engine.js';
import { panFor, prefersStill } from './motion.js';

const SUIT_NAMES = { m: '万', p: '筒', s: '条' };
const MELD_NAMES = { chi:'吃', peng:'碰', gang:'杠', angang:'暗杠', bugang:'补杠' };
const SEAT_VARS = [
  { '--mj-sx':'50%', '--mj-sy':'88%' }, { '--mj-sx':'85%', '--mj-sy':'50%' },
  { '--mj-sx':'50%', '--mj-sy':'12%' }, { '--mj-sx':'15%', '--mj-sy':'50%' },
];

function seatNode(seat, me) {
  const pos = (seat - me + 4) % 4;
  const name = h('span',{ class:'mj-seat__name' });
  const score = h('span',{ class:'mj-seat__score' });
  const dealer=h('span',{class:'mj-dealer',text:'庄'});
  const info = h('div',{class:'mj-seat__info'},portrait(seat),
    h('span',{class:'mj-seat__stats'},name,score),dealer);
  const hand = h('div',{ class:'mj-seat__hand' });
  const melds = h('div',{ class:'mj-seat__melds' });
  const node = h('div',{
    class:'mj-seat' + (seat === me ? ' is-me' : ''), vars:SEAT_VARS[pos], data:{ pos:String(pos) },
  }, info,hand,melds);
  return { node,name,score,dealer,info,hand,melds,pos,backCount:-1,meldKey:'',won:false };
}

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}
function setPose(tile, e) {
  if (!tile || prefersStill()) return;
  const b = tile.getBoundingClientRect();
  const clamp = n => Math.max(-1,Math.min(1,n));
  const u = clamp(2*(e.clientX-b.left)/b.width-1);
  const v = clamp(2*(e.clientY-b.top)/b.height-1);
  tile.style.setProperty('--mj-roll',(u*7.2).toFixed(1)+'deg');
  tile.style.setProperty('--mj-pitch',(-5.5-v*4.4).toFixed(1)+'deg');
  tile.style.setProperty('--mj-glint',(50+u*37).toFixed(0)+'%');
}

export function createTable({ me, modeName, audio, motion, discard, warn, busy }) {
  const seats = Array.from({length:4}, (_,i) => seatNode(i,me));
  const wall = h('span',{class:'mj-table__wall'});
  const last = h('div',{class:'mj-table__last'});
  const empty = h('span',{class:'mj-table__last-empty'});
  const center = h('div',{class:'mj-table__center'}, empty,
    h('div',{class:'mj-table__meta'},wall,h('span',{class:'mj-table__mode',text:modeName})));
  const direction = h('div',{ class:'mj-compass',attrs:{'aria-hidden':'true'} });
  const rows = seats.map(s=>h('div',{class:'mj-river',data:{pos:String(s.pos)}}));
  const felt = h('div',{class:'mj-table__felt'},direction,center,...rows,
    h('div',{class:'mj-table__ring'},...seats.map(s=>s.node)));
  const title = h('span');
  const missing = h('span',{class:'mj-missing'});
  const header = h('div',{class:'mj-myhand__head'},title);
  const hand = h('div',{class:'mj-hand'});
  const rack = h('div',{class:'mj-myhand'},header,hand);
  const node = h('div',{class:'mj-table'},felt,rack);
  let prior = null, source = null, press = null, suppress = 0, pose = null, moveFrame = 0;
  let highlight = null;
  const target = e=>e.target.closest('.mj-hand button:not(:disabled)');
  // 只查找已经摆到桌面上的同牌，不推断未公开的手牌或牌墙。
  const lit=new Set();
  function trace(code) {
    for (const copy of lit) copy.classList.remove('is-match');
    lit.clear();
    if (!code) return;
    for (const copy of felt.querySelectorAll('.mj-tile[data-tile]')) {
      if (copy.dataset.tile===code && !copy.closest('[hidden]')) {
        copy.classList.add('is-match');
        lit.add(copy);
      }
    }
  }
  const cancelPress = () => {
    if (press?.touch) trace(null);
    if (press) press.tile.classList.remove('is-held');
    press=null;
  };
  function dropPose() {
    if (moveFrame) cancelAnimationFrame(moveFrame);
    moveFrame = 0;
    if (pose) {
      trace(null);
      pose.classList.remove('is-raised');
      pose.style.removeProperty('--mj-roll');
      pose.style.removeProperty('--mj-pitch');
      pose.style.removeProperty('--mj-glint');
    }
    pose = null;
  }

  hand.addEventListener('pointerover', e => {
    const tile=target(e);
    if (!tile || e.pointerType === 'touch' || pose === tile || !tile.classList.contains('is-pickable')) return;
    dropPose();
    pose=tile;
    trace(tile.dataset.code);
    pose.classList.add('is-raised');
    setPose(tile,e);
    audio.cue('hover', (e.clientX/window.innerWidth-.5)*1.5);
  });
  hand.addEventListener('pointerout', e => {
    const tile=target(e);
    if (pose && pose === tile && !tile.contains(e.relatedTarget)) dropPose();
  });
  hand.addEventListener('pointerdown', e => {
    const tile=target(e);
    if (!tile || !e.isPrimary || e.button !== 0) return;
    suppress=0;
    press={ tile, x:e.clientX,y:e.clientY,id:e.pointerId, touch:e.pointerType==='touch', t:performance.now(), moved:false };
    if (press.touch && tile.classList.contains('is-pickable')) {
      tile.classList.add('is-held');
      trace(tile.dataset.code);
    }
  });
  hand.addEventListener('pointermove', e => {
    if (press && press.id===e.pointerId && Math.hypot(e.clientX-press.x,e.clientY-press.y)>10) {
      press.moved = true;
      if (press.touch) trace(null);
      press.tile.classList.remove('is-held');
    }
    if (pose && !moveFrame && e.pointerType!=='touch') {
      const tile=pose;
      moveFrame=requestAnimationFrame(()=>{moveFrame=0;if (pose===tile) setPose(tile,e);});
    }
  },{ passive:true });
  hand.addEventListener('pointercancel', () => { suppress=performance.now()+500;cancelPress();dropPose(); });
  hand.addEventListener('pointerup', () => {
    if (press?.moved || (press?.touch && performance.now()-press.t>440)) suppress=performance.now()+500;
    cancelPress();
  });
  hand.addEventListener('pointerleave', () => { if (press) suppress=performance.now()+500; cancelPress();dropPose(); });
  hand.addEventListener('contextmenu',e=>{ if (press?.touch) e.preventDefault(); });
  hand.addEventListener('focusin',e=>{
    const tile=target(e);
    if (tile?.matches('.is-pickable:focus-visible')) trace(tile.dataset.code);
  });
  hand.addEventListener('focusout',()=>{ if (!pose) trace(null); });
  hand.addEventListener('keydown', e=>{
    const current=target(e);
    if (!current || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
    const keys=[...hand.querySelectorAll('button:not(:disabled)')];
    let index=keys.indexOf(current);
    if (e.key==='ArrowRight') index+=1;
    if (e.key==='ArrowLeft') index-=1;
    if (e.key==='Home') index=0;
    if (e.key==='End') index=keys.length-1;
    e.preventDefault();
    keys[Math.max(0,Math.min(keys.length-1,index))]?.focus({preventScroll:true});
  });
  hand.addEventListener('click',e=>{
    const tile=target(e);
    if (!tile || busy() || (e.detail && performance.now()<suppress)) return;
    if (tile.classList.contains('is-blocked')) {
      motion.play(tile.querySelector('.mj-piece'),[0,-3,3,-2,0].map(x=>({transform:'translateX('+x+'px)'})),{duration:210});
      warn('请先打完缺门牌。',true);
      return;
    }
    if (!tile.classList.contains('is-pickable')) return;
    source = { code:tile.dataset.code, tile, rect:tile.querySelector('.mj-piece').getBoundingClientRect() };
    dropPose();
    discard(tile.dataset.code);
  });

  function updateSeat(player, active) {
    const s = seats[player.seat];
    const count = player.handCount ?? player.hand.length;
    const isTurn = player.seat === active;
    if (isTurn && !s.node.classList.contains('is-turn')) {
      motion.play(s.info, [{ transform:'scale(.97)' },{ transform:'scale(1.065)' },{ transform:'scale(1)' }], { duration:230 });
    }
    s.node.classList.toggle('is-turn',isTurn);
    const label = player.name + (player.seat === prior.dealer ? ' · 庄' : '');
    setText(s.name,player.name);
    s.dealer.hidden=player.seat!==prior.dealer;
    s.name.title=label;
    const points='积分 '+player.score;
    if (s.score.textContent && s.score.textContent !== points) {
      motion.points(s.info,player.score-s.points);
      motion.play(s.score,[{ transform:'translateY(-6px) scale(1.2)',color:'#fff' },{ transform:'none' }],{duration:380});
    }
    s.points=player.score;
    setText(s.score,points);
    if (player.seat !== me && s.backCount !== count) {
      const n=Math.min(3,count);
      if (Math.min(3,s.backCount)!==n || (s.backCount>3)!==(count>3)) {
        s.hand.replaceChildren(...Array.from({length:n},()=>face('','back')));
        if (count>3) s.hand.append(h('span',{class:'mj-seat__count'}));
      }
      if (count>3) setText(s.hand.lastElementChild,'×'+count);
      s.backCount=count;
    }
    const meldKey=player.melds.map(m=>m.type+':'+m.tiles.join('')).join('|');
    if (s.meldKey!==meldKey) {
      s.melds.replaceChildren(...player.melds.map(m=>{
        const label=MELD_NAMES[m.type]||'';
        const description=label+' '+m.tiles.map(tileLabel).join('、');
        return h('span',{class:'mj-meld',attrs:{title:description,'aria-label':description}},
          h('span',{class:'mj-meld__type',text:label}), ...m.tiles.map(code=>face(code)));
      }));
      const before=s.meldKey.split('|');
      const index=player.melds.findIndex((m,i) => !before[i]?.startsWith(m.type+':'));
      const meld=player.melds[index];
      if (prior.animated && meld) {
        const exposed=['chi','peng','gang'].includes(meld.type);
        const taken=exposed && prior.claimed?.by===meld.from && meld.tiles.includes(prior.claimed?.tile);
        const from=taken ? last.querySelector('.mj-tile') : !exposed && player.seat===me
          ? [...hand.children].find(button=>button.dataset.code===meld.tiles[0]) : null;
        motion.salute(s.melds.children[index],
          ['chi','peng'].includes(meld.type) ? meld.type : 'gang',panFor(s.pos),from);
      }
      s.meldKey=meldKey;
    }
    if (player.won && !s.won) {
      const badge = h('span',{ class:'mj-seat__won',text:'已和' });
      s.node.append(badge);
      if (prior.animated && !prior.over) motion.salute(badge,'win',panFor(s.pos));
      s.won=true;
    }
  }

  function syncHand(player, live, drawn, played, ting) {
    setText(title,player.name+' · 手牌 '+player.hand.length+' 张');
    const suit = player.missing;
    if (suit) {
      setText(missing,'缺 '+(SUIT_NAMES[suit]||suit));
      if (!missing.isConnected) header.append(missing);
    } else missing.remove();
    const must = suit && player.hand.some(code=>tileSuit(code)===suit);
    const before = new Map();
    const available = new Map();
    for (const button of hand.children) {
      if (played && button===source?.tile) continue;
      if (!prefersStill()) before.set(button,button.getBoundingClientRect().left);
      const code=button.dataset.code;
      if (!available.has(code)) available.set(code,[]);
      available.get(code).push(button);
    }
    if (played) source?.tile.remove();
    const buttons=player.hand.map(code=>available.get(code)?.shift() || face(code,'hand'));
    for (const remaining of available.values()) for (const el of remaining) el.remove();
    const newIndex=drawn ? player.hand.lastIndexOf(drawn) : -1;
    if (played || !live) { dropPose();cancelPress(); }
    if (drawn || played || !live) highlight = null;
    if (newIndex>=0) highlight=buttons[newIndex];
    buttons.forEach((button,i) => {
      if (hand.children[i]!==button) hand.insertBefore(button,hand.children[i]||null);
      const code=button.dataset.code;
      const blocked = live && must && tileSuit(code)!==suit;
      button.disabled=!live;
      button.classList.toggle('is-pickable',live && !blocked);
      button.classList.toggle('is-blocked',Boolean(blocked));
      button.classList.toggle('is-priority',Boolean(must && !blocked && tileSuit(code)===suit));
      button.classList.toggle('is-drawn',button===highlight);
      button.classList.toggle('is-ready',live && ting.includes(code));
      if (live && ting.includes(code)) button.setAttribute('aria-description','打出可听');
      else button.removeAttribute('aria-description');
    });
    if (before.size) {
      buttons.forEach((button,i)=>{
        const left=before.get(button);
        if (left!=null) {
          const dx=left-button.getBoundingClientRect().left;
          if (Math.abs(dx)>1) motion.play(button,[{transform:'translateX('+dx+'px)'},{transform:'none'}],
            {duration:184,easing:'cubic-bezier(.2,.85,.34,1)'});
        } else if (i===newIndex) {
          motion.play(button.querySelector('.mj-piece'),[
            { opacity:.18,transform:'translateY(-20px) rotateY(-42deg)' },
            { opacity:1,transform:'translateY(1px) rotateY(0)',offset:.74 },
            { opacity:1,transform:'translateY(-3px)' },
          ],{duration:279,delay:111,fill:'backwards',easing:'ease-out'});
        }
      });
    }
  }

  function showDiscards(publicRows,previous) {
    rows.forEach((row,i)=>{
      const codes=publicRows?.[i] || [];
      const stamp=codes.join(',');
      if (row.dataset.tiles===stamp) return;
      row.dataset.tiles=stamp;
      row.setAttribute('aria-label',seats[i].name.textContent+' 已打出 '+codes.map(tileLabel).join('、'));
      row.replaceChildren(...codes.map(code=>face(code)));
      if (previous && codes.length && previous.by===i && previous.tile===codes.at(-1)) {
        motion.play(row.lastChild,[{opacity:0,transform:'translateY(-8px)'},{opacity:1,transform:'none'}],
          {duration:208,easing:'ease-out'});
      }
    });
  }

  function update(state,publicRows,ting=[]) {
    trace(null);
    const previous = prior;
    const active = state.phase === 'playing' ? actorSeat(state) : -1;
    const current = state.lastDiscard;
    const count = state.wallCount ?? state.wall.length;
    // 轮询可能跳过多次摸打。按最后一张确认的出牌更新，不重播过期动作。
    const played = previous && current && !previous.pending && previous.active===current.by && previous.drew;
    const changedDiscard = current && (current.by!==previous?.by || current.tile!==previous?.tile);
    const freshDraw = previous && count < previous.count;
    const live = state.phase==='playing' && !state.pending && active===me && state.drew;
    const origin = played && current.by===me && source?.code===current.tile ? source.rect : null;
    prior = { active, dealer:state.dealer, drew:state.drew, count, pending:Boolean(state.pending),
      animated:Boolean(previous), over:state.phase==='over', by:current?.by, tile:current?.tile,
      claimed:!current && previous?.pending ? {by:previous.by,tile:previous.tile} : null };
    setText(wall,'牌墙 '+count+' 张');
    setText(empty,state.phase==='over' ? '本局结束' : state.pending?.kind==='missing' ? '定缺' :
      !state.drew ? '摸牌' : state.players.some(p=>p.melds.length || p.won) ? '出牌' : '庄家出牌');
    const pos=active<0 ? 0 : seats[active].pos;
    direction.dataset.turn=String(pos);
    direction.classList.toggle('is-over',active<0);
    if (previous && previous.active!==active && active>=0) {
      const from = previous.active<0 ? pos : seats[previous.active].pos;
      const by = (pos-from+4)%4;
      motion.play(direction,[
        {transform:'rotate('+(-90*from)+'deg)'},{transform:'rotate('+(-90*(from+(by===3?-1:by)))+'deg)'},
      ],{duration:332,easing:'cubic-bezier(.16,.64,.25,1)'});
    }
    state.players.forEach(p=>updateSeat(p,active));
    showDiscards(publicRows,previous);
    felt.classList.toggle('with-melds',state.players.some(p=>p.melds.length));
    syncHand(state.players[me],live,freshDraw && state.lastDrawn?.seat===me ? state.lastDrawn.tile : null,played && current.by===me,ting);
    if (current) {
      if (played || changedDiscard || !last.parentElement) {
        const tile=face(current.tile);
        const name=state.players[current.by].name;
        last.replaceChildren(h('span',{class:'mj-table__last-label',attrs:{title:name+' 打出'}},
          h('span',{text:name}),' 打出'),tile);
        if (empty.parentElement) empty.replaceWith(last);
        if (played) {
          const from=seats[current.by];
          const fromRect=origin || (from.hand.querySelector('.mj-tile') || from.info).getBoundingClientRect();
          motion.fly(tile,fromRect,from.pos);
        }
      }
    } else if (last.parentElement) last.replaceWith(empty);
    if (played || changedDiscard || !live) source=null;
    if (freshDraw && live) audio.cue('draw');
    if (state.pending?.actor===me && previous && state.pending.kind==='claim') audio.cue('ready');
    if (!previous && !current && !state.result) {
      motion.deal([...hand.children],[...felt.querySelectorAll('.mj-tile--back')]);
    }
  }
  // 放不下的方向可在出牌记录中单独查看。按整排六张预留空间，避免每打出一张就挪座。
  function fitRivers() {
    const w=felt.clientWidth,h=felt.clientHeight,disk=direction.offsetWidth;
    const b=seats.map(({node})=>({height:node.offsetHeight,width:node.offsetWidth}));
    const rimH=(h-disk)*.5;
    const available=(seat)=>rimH-Math.max(6,.12*h-b[seat].height*.5)-b[seat].height;
    const gaps=seats.map(({pos},i)=>{
      const front=pos===0 || pos===2;
      const sidesBelow=!front && w<620;
      const safe=front?available(i):sidesBelow?
        (h-b[i].height)*.5-8 : (w-disk)*.5-b[i].width-w*.0255-8;
      const maxTile=front ? Math.min(w*.025+8,h*.056,disk*.138,31)
        : sidesBelow ? Math.min(20,(b[i].width-6)/6) : Math.min(31,h*.055,disk*.138);
      const size=Math.floor(Math.min(maxTile,(safe-13)/(front || sidesBelow?1.42:1)));
      return {size,drop:sidesBelow ? b[i].height*.5+7 : 0};
    });
    rows.forEach((row,i)=>{
      const {size,drop}=gaps[i];
      row.hidden=size<12;
      row.style.setProperty('--river-tile',Math.max(12,size)+'px');
      row.style.setProperty('--river-drop',drop+'px');
    });
  }
  return { node,felt,rack,hand,update,fitRivers,dispose(){ cancelPress(); dropPose();source=null; } };
}

// The native page and React table measure the same felt, rack and overlays.
export function overlayHeight(el) {
  if (!el || !['fixed','sticky'].includes(getComputedStyle(el).position)) return 0;
  return el.getBoundingClientRect().height;
}

export function fitTableLayout(root, top, game) {
  if (!game || !root.isConnected) return;
  const header=document.querySelector('.phead');
  const topH=overlayHeight(header);
  const bottomH=overlayHeight(document.querySelector('.mobile-dock'));
  // 矮横屏的导航在文档流中。开局或旋转时仅对齐一次，允许手动上下滑动。
  if (game.forceAlign && (header || window.scrollY>0)) {
    const offset=root.getBoundingClientRect().top-topH;
    if (Math.abs(offset)>1) window.scrollTo({top:Math.max(0,window.scrollY+offset),behavior:'instant'});
  }
  const oldScroll=window.scrollY;
  const rect=root.getBoundingClientRect();
  const zoom=rect.width / (root.offsetWidth || 1) || 1;
  const available=(window.innerHeight - topH - bottomH) / zoom;
  const {felt,rack}=game.table;
  game.node.style.setProperty('--mj-tools-w',(top.lastElementChild.offsetWidth+15)+'px');
  game.node.style.setProperty('--mj-brand-w',(top.firstElementChild.offsetWidth+15)+'px');
  const before=(felt.getBoundingClientRect().top - rect.top)/zoom;
  const rail=parseFloat(getComputedStyle(game.table.node).paddingBottom);
  const short = window.innerHeight <= 560 && window.innerWidth > window.innerHeight;
  const width=felt.clientWidth;
  const floor=short && width>485 ? 144 : (width<560 ? 213 : 237);
  const gap=parseFloat(getComputedStyle(game.node).rowGap);
  const controlH=game.node.querySelector('.mj-actions')?.offsetHeight;
  const controls=controlH || game.buttonHeight || (short ? 32 : window.innerHeight<=715 && width<560 ? 37 : 44);
  if (controlH) game.buttonHeight=controlH;
  const after=rack.offsetHeight + rail + controls + gap + parseFloat(getComputedStyle(root).paddingBottom);
  const limit = Math.min(1000, Math.max(420,width*1.92));
  let height=Math.max(floor,Math.min(limit,Math.floor(available-before-after)));
  const setGeometry=()=>{
    felt.style.setProperty('--mj-table-h',height+'px');
    felt.classList.toggle('is-short',height < 360);
    felt.classList.toggle('is-low',width>485 && height < 231);
    felt.classList.toggle('is-portrait',width < height*1.21);
    felt.classList.toggle('is-wide',width > height*2);
    felt.classList.toggle('is-verywide',width>=620 || (width>485 && width>height*2.15));
    felt.classList.toggle('is-compact',height<330 || width<555);
  };
  const byPos=pos=>felt.querySelector('.mj-seat[data-pos="'+pos+'"]');
  const north=byPos(2),south=byPos(0),east=byPos(1),west=byPos(3);
  const middle=felt.querySelector('.mj-table__center');
  const compass=felt.querySelector('.mj-compass');
  // 用实际字体、昵称、副露行数和和牌标记测量上下两席的占地。
  // 过矮的设备优先保住可点的牌和按钮，必要时允许纵向滚动。
  for (let i=0;i<4;i++) {
    setGeometry();
    const lateral=Math.max(east.offsetHeight,west.offsetHeight);
    const busy = !!felt.querySelector('.mj-meld') && width<586;
    const occupied=Math.max(middle.offsetHeight,compass.offsetHeight,busy ? lateral : 0);
    const needed=Math.ceil(Math.max(south.offsetHeight,north.offsetHeight)*2+occupied+24);
    if (height>=needed && height>=lateral+14) break;
    height=Math.max(needed,lateral+14);
  }
  setGeometry();
  const topSpace=(height-Math.max(middle.offsetHeight,compass.offsetHeight))/2-5;
  const inset=el=>Math.max(6,Math.min(topSpace-el.offsetHeight,height*.12-el.offsetHeight/2));
  felt.style.setProperty('--mj-north',inset(north)+'px');
  felt.style.setProperty('--mj-south',inset(south)+'px');
  game.table.fitRivers();
  game.node.style.setProperty('--mj-reserve',(controls+gap)+'px');
  root.style.setProperty('--mj-vp',Math.max(available,0)+'px');
  // 试算较矮的牌桌会让浏览器把整个页面的滚动位置截到零。
  // 在本次同步测量内恢复原位置，保留玩家手动回看日志的进度。
  if (oldScroll > window.scrollY) window.scrollTo({top:oldScroll,behavior:'instant'});
  const modal = game.node.querySelector('.mj-modal-wrap');
  const orient=window.innerWidth > window.innerHeight;
  const frame=game.node.getBoundingClientRect();
  const clipBottom=window.innerHeight-bottomH;
  if (modal) {
    const reserve=game.node.querySelector('.mj-roombar')?.offsetHeight||0;
    const span=Math.max(110,available-10);
    const top=Math.max(reserve,(topH-frame.top)/zoom);
    const bottom=Math.max(0,(frame.bottom-clipBottom)/zoom);
    game.node.style.setProperty('--mj-modal-height',span+'px');
    game.node.style.setProperty('--mj-modal-start',Math.min(top,Math.max(0,frame.height/zoom-115))+'px');
    game.node.style.setProperty('--mj-modal-end',Math.min(bottom,Math.max(0,frame.height/zoom-top-115))+'px');
  } else if (game.orient!==orient || game.hadDialog || game.forceAlign || game.lastWidth!==window.innerWidth
      || Math.abs(frame.height-(game.previousHeight||0))>2) {
    const delta=frame.bottom-clipBottom;
    if (delta>0 || rect.top<topH-1) {
      const top=Math.max(0,window.scrollY + rect.top-topH);
      window.scrollTo({top:Math.max(top,window.scrollY+delta+3),behavior:'instant'});
    }
  }
  game.orient=orient;
  game.lastWidth=window.innerWidth;
  game.previousHeight=frame.height;
  game.hadDialog=!!modal;
  if (game.forceAlign) game.log.scrollTop=game.log.scrollHeight;
  game.forceAlign=false;
}
