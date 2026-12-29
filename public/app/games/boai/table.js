/* Original model atlases, board layout and player-facing copy. Rules stay in engine.js. */
import { h } from '../../core/dom.js'
import { BOARD, RULES } from './engine.js'

export const label = [
  '博爱之家','中大采集室','市献血车①','博爱挑战','省献血车①','东大医学院','省血液中心','鼓楼逸夫馆','热血事件',
  '捐友办公室','市献血车②','南京市红会','南医大站','博爱挑战','捐友纪念林','市献血车③','江苏省红会','热血事件',
  '三献展台','江苏骨髓库','省献血车②','博爱挑战','市献血车④','南大接受站','市血液中心','仙林大活','热血事件',
  '市红会眼库','省献血车③','南大红会','苏州南雍楼','博爱挑战','志愿者小屋','南中医大站','热血事件','省献血车④',
]
export const reference = {
 1:'造型参考中大医院门诊入口',
 5:'校园地标 · 东南大学大礼堂',
 7:'以报告厅的讲台和座席为意象',
 11:'办公楼造型示意',
 12:'校园地标 · 南京医科大学江宁校区图书馆',
 23:'校园地标 · 南京大学杜厦图书馆',
 24:'造型参考南京玉桥献血屋',
 25:'建筑原型 · 敬文学生活动中心',
 27:'眼库服务楼示意',
 29:'校园地标 · 南京大学北大楼',
 30:'建筑原型 · 南雍楼',
 33:'校园地标 · 南京中医药大学汉中门校门'
}
const tone = t => t.kind === 'facility' ? ({'无偿献血':'red','造血干细胞捐献':'green','遗体与器官捐献':'blue'})[t.group] : t.deck || t.kind
export const xy = n => n <= 9 ? [9-n,9] : n <= 18 ? [0,18-n] : n <= 27 ? [n-18,0] : [9,n-27]
export const num = i => String(i).padStart(2,'0')
export const I = (cl,...kids)=>h('span',{class:cl},...kids)
export const D = (cl,...kids)=>h('div',{class:cl},...kids)
export const B = (cl,content,fn,props={})=>h('button',{class:cl,type:'button',on:fn?{click:fn}:{},...props},content)
export const glyphs = {
 exit:'M10 4H4v16h6M9 12h12m-5-5 5 5-5 5',
 close:'M6 6l12 12M18 6 6 18',
 book:'M12 6Q8 2 2 5v14q6-3 10 0 4-3 10 0V5q-6-3-10 1v13',
 list:'M7 5h14M7 12h14M7 19h14M3 5h.1M3 12h.1M3 19h.1',
 history:'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l3 2',
 speed:'M4 19a10 10 0 1 1 16 0H4ZM12 5v2M5.7 8l1.4 1.4M18.3 8l-1.4 1.4M12 15l3-5M12 15h.01',
 gear:'M12 8a4 4 0 1 0 .001 8A4 4 0 0 0 12 8M10 2h4l.6 2.7 2 .9L19 4.4l2.4 3.7-2 2.1v3.5l2 2.2-2.4 3.7-2.4-1.2-2 .9L14 22h-4l-.6-2.7-2-.9L5 19.6l-2.4-3.7 2-2.1v-3.6l-2-2.1L5 4.4l2.4 1.2 2-.9z',
 chat:'M21 5v12a2 2 0 0 1-2 2H9l-6 3V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2ZM8 9h8M8 13h5',
 zoom:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 pin:'M12 22S4 14 4 9A8 8 0 0 1 20 9Q20 14 12 22ZM12 6a3 3 0 1 0 .01 6A3 3 0 0 0 12 6',
 arrow:'M3 12h17m-7-7 7 7-7 7',
 next:'M8 5l7 7-7 7',
 dice:'M6 3h12q3 0 3 3v12q0 3-3 3H6q-3 0-3-3V6q0-3 3-3ZM8 8h.2M16 16h.2M12 12h.2M16 8h.2M8 16h.2',
 sound:'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q7 7 0 14',
 mute:'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
 users:'M6 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM2 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2M17 4a4 4 0 0 1 0 7m1 3q4 1 4 6',
 heart:'M12 21C6 17 2 14 2 8a5 5 0 0 1 10-1A5 5 0 0 1 22 8c0 6-4 9-10 13Z',
 copy:'M8 8h12v13H8zM4 16H3V3h12v1',
}
export function icon(id) {
 return h('svg',{class:'glyph',viewBox:'0 0 24 24',fill:id==='heart'?'currentColor':'none',stroke:'currentColor','stroke-width':1.85,'stroke-linecap':'round','stroke-linejoin':'round',aria:{hidden:'true'}},h('path',{d:glyphs[id]}))
}
export const avatar = (i,cl='')=>h('i',{class:`filigree figure ${cl}`,aria:{hidden:'true'},vars:{u:`${(i%4)*100/3}%`,v:i>=4?'100%':'0%'}})
const siteModel={11:'municipal-office',23:'duxia-library',27:'eye-bank'}
export const place = n=>h('i',{class:'filigree building'+(siteModel[n]?' '+siteModel[n]:''),aria:{hidden:'true'},vars:{u:n%6*20+'%',v:Math.floor(n/6)*20+'%'}})
export const jewel = ()=>h('i',{class:'filigree jewel',aria:{hidden:'true'}})
export const heart = v=>I('hearts',icon('heart'),String(v))
export const seat = i=>I('pin c'+i,String(i+1))
export const tag = (i,suffix='')=>I('pawn c'+i+' '+suffix,avatar(i),seat(i))
export const who = (s,id)=>s.players.find(p=>p.id===id)
export const count = (s,p,l)=>Object.values(s.facilities).filter(f=>f.owner===p.id&&f.level===l).length
export const progress = s=>`${s.winners.length} / ${Math.ceil(s.players.length*RULES.winShare)}`
// The plinth meets the bottom of each model, even for low, wide silhouettes.
const lift=[-5,-2,6,9,0,-3,-1,0,6,3,6,-5,-2,9,-1,6,-3,6,3,6,1,9,6,13,1,-1,6,1,0,6,0,9,-3,2,6,1]
export const miniature=n=>h('div',{class:'miniature',vars:{ground:lift[n]+'%',base:n===29?'13%':'3%'}},place(n))
const specialText={
 11:'正常停留获得 1 点爱心值，下一回合按骰点前进时额外走 3 格，连掷和双六直达不消耗加步。爱心值第二次归零时，直接来这里领取 1 点救济金。',
 16:'正常停留获得 1 点爱心值，下回合可额外行动一次。爱心值首次归零时，直接来这里领取 3 点救济金。',
 18:'选一位伙伴回答「博爱挑战」题。对方答对，你付给对方 1 点爱心值。对方答错，向你支付 1 点。',
 29:'答对可将一处见习服务转为正式服务，答错不扣分。每人最多答题两次。拥有「南小红」称号的玩家在这里还可获得 2 点爱心值。',
 32:'参加志愿服务培训，获得 1 点爱心值。下一个自己的回合暂停一次。'
}
export function landmark(t,f,p) {
 if(t.kind==='facility'){
   if(!f?.owner)return `首次到访时，支付 ${t.cost} 点爱心值成为见习志愿者。余额不足时只扣现有点数。答对题目，返还本次所付点数。`
   if(p?.id===f.owner)return f.level==='formal'?`你已转正，停留可获得 ${t.cost} 点爱心值。`:`你已在这里见习。再次停留可转正，并获得 ${t.cost} 点爱心值。`
   return `停留时向志愿者支付 ${t.cost} 点爱心值，余额不足时只付现有点数。`+(f.level==='trainee'?'在对方转正前第二次到访，有机会抢先转正。':'')
 }
 if(t.deck==='event')return '抽一张热血事件卡，按卡面结算。累计完成 10 次热血事件可获得「南小红」称号。'
 if(t.deck==='challenge')return '答对获得 1 点，答错扣 2 点。也可以支付 1 点放弃。'
 if(!t.index)return '从这里出发。正常经过或停在这里，都获得 1 点爱心值。'
 return specialText[t.index]||RULES.specialTiles[t.name]
}
export function scenery(detail=false){
 const full='/assets/map.webp'
 const preview=typeof document!=='undefined'&&document.querySelector('link[data-boai-map]')?.href
 const src=detail||!preview?full:preview
 const fallback=e=>{if(src!==full&&!e.target.src.endsWith(full))e.target.src=full}
 const lights=[[46,65],[35,72],[11,54],[49,75],[53,82],[42,92],[6,36],[90,42],[93,47],[53,66],[33,88],[43,82]]
 const garden=D('garden',h('img',{src,on:{error:fallback},alt:'南京大学北大楼、城墙、水岸和献血车组成的微缩金陵',draggable:'false',fetchpriority:'high'}),
   ...lights.map(([x,y],i)=>h('i',{class:'sparkle',vars:{x:x+'%',y:y+'%',d:(-i*.71)+'s'}})),
   ...Array.from({length:9},(_,i)=>h('i',{class:'petal',vars:{x:[17,25,37,43,69,79,87,92,65][i]+'%',y:[25,39,19,33,19,26,42,55,65][i]+'%',d:(-i*.99)+'s'}})))
 if(preview&&detail)garden.style.background='center / cover url("'+preview+'")'
 return garden
}

/** Seat numbers on the game board always show location. The facility flag is independent. */
export function paintOccupants(tile,seats,turn){
 const list=[...seats].sort((a,b)=>a-b)
 const n=list.length
 const active=list.includes(turn)
 const lead=active?turn:list[0]
 tile.querySelector('.boai-tokens')?.remove()
 tile.classList.toggle('occupied',n>0)
 tile.classList.toggle('is-current',active)
 tile.classList.toggle('group',n>1)
 tile.classList.toggle('crowd',n>4)
 if(!n){
  delete tile.dataset.seats
  for(const prop of ['--band','--lead','--tint'])tile.style.removeProperty(prop)
  return
 }
 tile.dataset.seats=list.map(i=>i+1).join(',')
 tile.style.setProperty('--lead','var(--piece-'+lead+')')
 tile.style.setProperty('--tint','var(--tint-'+lead+')')
 const bands=list.map((id,j)=>'var(--piece-'+id+') '+(100*j/n)+'% '+(100*(j+1)/n)+'%')
 tile.style.setProperty('--band','linear-gradient(90deg,'+bands.join(',')+')')
 // Numbered badges are kept in seat order, even when the active player changes.
 // Put the active volunteer in front so the turn indicator and red cap agree.
 const visible=n<3?list:[...list.filter(i=>i!==lead).slice(0,2),lead]
 const models=visible.map(id=>I('boai-token c'+id+(id===lead?' front':''),avatar(id)))
 const labels=list.map(id=>I('seat-label c'+id+(active&&id===turn?' now-here':''),String(id+1)))
 tile.append(h('span',{class:'boai-tokens',aria:{hidden:'true'},data:{count:n}},
   I('figure-stack',...models),I('seat-labels',...labels)))
}

export function updateTile(tile,s,n,landingSeat){
 const lastStop=landingSeat!=null
 const t=BOARD[n],f=s.facilities[n],owner=f?.owner&&who(s,f.owner)
 const here=s.players.filter(p=>!p.retired&&p.position===n)
 const info=[n+' 号格',t.name,t.cost?`${t.cost} 点爱心值`:'',lastStop?'最近落点':'',
  owner?`${owner.name}（${f.level==='formal'?'正式':'见习'}）`:'',...here.map(p=>`${p.seat+1} 号 ${p.name}`)].filter(Boolean).join('，')
 tile.title=info
 tile.setAttribute('aria-label',info)
 tile.classList.toggle('last-stop',lastStop)
 if(lastStop)tile.style.setProperty('--landing','var(--piece-'+landingSeat+')')
 else tile.style.removeProperty('--landing')
 tile.classList.toggle('served',Boolean(owner))
 tile.querySelector('.claim')?.remove()
 if(owner)tile.append(I('claim c'+owner.seat+' '+f.level,(f.level==='formal'?'★':'·')+(owner.seat+1)))
 if(here.length||tile.dataset.seats)paintOccupants(tile,here.map(p=>p.seat),s.phase==='over'?-1:s.turn)
}

export function makeBoard(s,hit,open,{mini=false,detail=false}={}){
 const center=D('garden-inset',scenery(detail))
 if(!mini&&open)center.append(B('map-view',[icon('zoom'),I('','放大地图')],open,{title:'放大地图'}))
 const lastMove=s?.bills?.find(b=>b.events.some(e=>e.type==='move'))?.events.findLast(e=>e.type==='move')
 const tiles=BOARD.map(t=>{
   const n=t.index,[x,y]=xy(n)
   const tile=h(mini?'div':'button',{class:['boai-tile','t-'+tone(t),!n?'is-start':''],
     type:mini?null:'button',data:{tile:n},vars:{x:x+1,y:y+1},on:mini?{}:{click:()=>hit(n)}},
     I('tile-meta',I('idx',num(n)),t.cost?heart(t.cost):null),
     I('tile-art',place(n)),I('boai-tile__name',label[n]))
   if(s)updateTile(tile,s,n,n===lastMove?.to?lastMove.seat:null)
   return tile
 })
 return D('frame',D('boai-board',center,...tiles))
}
