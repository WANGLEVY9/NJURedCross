/* global AudioContext, cancelAnimationFrame, clearTimeout, performance, requestAnimationFrame, setTimeout, window */
import { h } from '../../core/dom.js'
import { BOARD } from './engine.js'
import { I,D,B,avatar,icon,heart,paintOccupants,updateTile,num,label } from './table.js'
import { facePoints,dieImage,throwPair } from './toss.js'

export function die(value,flip=false){
 const src=dieImage(value)
 return h('span',{class:'die'+(flip?' second':''),aria:{hidden:'true'}},
  src?h('img',{class:'die-image',alt:'',src,draggable:'false'}):
   I('die-face face-'+value,...facePoints[value-1].map(n=>I('pip dot'+n))))
}
export const dicePair=roll=>I('dice-pair',die(roll?.d1||1),die(roll?.d2||4,true))
export function route(before,after) {
 const seat=before.turn,p=before.players[seat],end=after.players[seat].position
 if(!after.lastRoll||before.lastRoll||before.pending||before.phase==='over')return null
 const roll=after.lastRoll
 const path=[]
 // Reconnect snapshots can span several actions. Never replay old dice from
 // the previous seat, or infer a missing stop from the final balance.
 if(after.actionSeq){
  if(after.actionSeq!==(before.actionSeq||0)+1)return null
  const events=after.bills[0].events.filter(e=>e.seq===after.actionSeq&&e.seat===seat)
  const moves=events.filter(e=>e.type==='move')
  if(!events.some(e=>e.type==='roll')||!moves.length)return null
  for(const move of moves){
   if(move.jump)path.push({index:move.to,jump:true})
   else for(let i=1;i<=move.steps;i++)path.push({index:(move.from+i)%BOARD.length})
  }
  const event=events.find(e=>e.type==='event')?.card||null
  return {roll,seat,start:p.position,end,path,event,landing:moves[0].to}
 }
 // Legacy snapshots have no itemised bill.
 if(roll.total===12){
  let i=p.position
  do{i=(i+1)%BOARD.length}while(!['special','start'].includes(BOARD[i].kind)&&i!==p.position)
  path.push({index:i,jump:true})
 }else{
  for(let i=1;i<=roll.total+p.extraSteps;i++)path.push({index:(p.position+i)%BOARD.length})
 }
 const landing=path.at(-1).index
 const event=BOARD[landing].deck==='event'?after.lastEventCard:null
 if(landing!==end)path.push({index:end,jump:true})
 return {roll,seat,start:p.position,end,path,event,landing}
}
export function soundKit(enabled){
 let ctx
 function unlock(){
  if(!enabled()||!window.AudioContext)return
  try{ctx??=new AudioContext();if(ctx.state==='suspended')ctx.resume().catch(()=>{})}catch{}
 }
 function tone(freq,duration,volume=.04,delay=0,shape='sine',end=freq){
  if(!ctx||!enabled()||ctx.state!=='running')return
  const t=ctx.currentTime+delay,osc=ctx.createOscillator(),env=ctx.createGain()
  osc.type=shape;osc.frequency.setValueAtTime(freq,t);osc.frequency.exponentialRampToValueAtTime(end,t+duration)
  env.gain.setValueAtTime(.0001,t);env.gain.exponentialRampToValueAtTime(volume,t+.005);env.gain.exponentialRampToValueAtTime(.0001,t+duration)
  osc.connect(env);env.connect(ctx.destination);osc.start(t);osc.stop(t+duration+.02)
 }
 function play(kind,n=0){
  if(kind==='toss'){tone(280,.052,.028,0,'triangle',147);tone(343,.046,.024,.047,'triangle',166)}
  else if(kind==='hit'){
   const gain=.072*Math.pow(.52,n)
   tone(320+37*n,.074,gain,0,'triangle',82)
   tone(1090+106*n,.027,gain*.52,.002,'sine',560)
   tone(1890-89*n,.018,gain*.22,.004,'sine',880)
  }
  else if(kind==='step')tone(420+22*n,.074,.044,0,'sine',231+n*12)
  else if(kind==='land'){tone(554,.25,.041);tone(830,.39,.034,.071)}
  else if(kind==='win')[523,659,784,1046].forEach((f,i)=>tone(f,.56,.046,i*.11))
  else if(kind==='right'){tone(659,.39,.035);tone(988,.33,.038,.093)}
  else if(kind==='wrong')tone(349,.31,.032,0,'sine',277)
  else tone(510,.075,.025,0,'triangle',367)
 }
 return {unlock,play,close:()=>{ctx?.close().catch(()=>{});ctx=null}}
}
function pause(ms,signal){
 return new Promise(resolve=>{
   if(signal.aborted){resolve(false);return}
   const stop=()=>{clearTimeout(timer);resolve(false)}
   let timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve(true)},ms)
   signal.addEventListener('abort',stop,{once:true})
 })
}
// Milliseconds. Each ordinary step has an audible touchdown and a stationary
// beat before the next takeoff. The last stop gets its own reading time.
const pace={hop:320,rest:180,jump:760,transfer:700,landing:2000,stillDice:700}
export const stepMs=pace.hop+pace.rest
// The piece has one position and one clock for the entire route. Switching
// tiles only advances the segment index, never the transform's origin.
function walk(board,tiles,leg,signal,audio,placeMover,rate){
 const {seat,start,end,path}=leg
 const moving=I('traveller c'+seat,avatar(seat),I('seat-label c'+seat,String(seat+1)))
 moving.setAttribute('aria-hidden','true')
 const sprite='.boai-token.c'+seat+' .figure'
 // Read the exact resting place in a group, including after a device
 // rotates. Each sizing copy is hidden and removed before the next paint.
 function restingPlace(n){
  const probe=tiles[n].cloneNode(false)
  probe.removeAttribute('data-tile')
  probe.style.visibility='hidden'
  placeMover(n,true,probe)
  board.append(probe)
  const r=probe.querySelector(sprite)?.getBoundingClientRect()
  probe.remove()
  return r
 }
 let stops,arc,leap
 function measure(){
  const b=board.getBoundingClientRect()
  const size=moving.offsetWidth
  const point=t=>{
   const r=t.getBoundingClientRect()
   return {x:r.left-b.left+r.width/2,y:r.top-b.top+r.height*.4,scale:1}
  }
  stops=[point(tiles[start]),...path.map(({index})=>point(tiles[index]))]
  const align=(p,r)=>{
   if(r?.width){
    p.x=r.left-b.left+r.width/2
    p.y=r.top-b.top+r.height/2
    p.scale=r.width/size
   }else p.scale=.55
  }
  align(stops[0],restingPlace(start))
  align(stops.at(-1),restingPlace(end))
  arc=Math.min(17,tiles[start].offsetHeight*.2)
  leap=Math.min(b.height*.16,88)
 }
 placeMover(start,false)
 board.append(moving)
 measure()
 return new Promise(resolve=>{
  let request,lit,segment=0,elapsed=0,last=performance.now()
  const highlight=t=>{
   if(lit===t)return
   lit?.classList.remove('lit')
   lit=t
   lit?.classList.add('lit')
  }
  const finish=ok=>{
   cancelAnimationFrame(request)
   signal.removeEventListener('abort',stop)
   window.removeEventListener('resize',measure)
   moving.remove()
   highlight(null)
   resolve(ok)
  }
  const stop=()=>finish(false)
  const duration=item=>item.jump?pace.jump:pace.hop
  function frame(now){
   // A delayed frame must not consume an entire rest between two hops.
   // Scale only the travel clock, leaving dice and final reading time intact.
   elapsed+=Math.min(66,Math.max(0,now-last))*rate
   last=Math.max(last,now)
   let item=path[segment]
   if(elapsed>=duration(item)){
    if(segment===path.length-1)return finish(true)
    audio.play('step',segment)
    elapsed-=duration(item)+(item.jump||path[segment+1].jump?pace.transfer:pace.rest)
    item=path[++segment]
   }
   const p=Math.max(0,elapsed/duration(item))
   const a=stops[segment],b=stops[segment+1],k=4*p*(1-p)
   const x=a.x+(b.x-a.x)*p,y=a.y+(b.y-a.y)*p-k*(item.jump?leap:arc)
   const scale=a.scale+(b.scale-a.scale)*p+k*.075
   moving.style.transform='translate3d('+x+'px,'+y+'px,0) translate(-50%,-50%) scale('+scale+')'
   const near=segment+(p>=.5?1:0)
   highlight(near?tiles[path[near-1].index]:null)
   request=requestAnimationFrame(frame)
  }
  if(signal.aborted)return stop()
  signal.addEventListener('abort',stop,{once:true})
  window.addEventListener('resize',measure)
  frame(last)
 })
}
export async function showRoll(root,leg,audio,cancel,quiet=false,rate=1,state){
 const {seat,roll,start,end}=leg
 const signal=cancel.signal
 const board=root.querySelector('.play .boai-board')
 if(!board)return
 // The tile's own lead may be someone we are passing. Keep the traveller's
 // colour on the board for the whole throw, including the landing pause.
 board.style.setProperty('--mover','var(--piece-'+seat+')')
 board.style.setProperty('--mover-tint','var(--tint-'+seat+')')
 const tiles=[...board.querySelectorAll('.boai-tile')]
 const button=root.querySelector('.play-action .roll')
 if(button){
  button.setAttribute('aria-disabled','true')
  button.replaceChildren(icon('dice'),I('','掷骰中'))
 }
 const seated=t=>t.dataset.seats?.split(',').map(x=>Number(x)-1)||[]
 const placeMover=(n,include,target=tiles[n])=>{
  const ids=seated(tiles[n]).filter(i=>i!==seat)
  if(include)ids.push(seat)
  paintOccupants(target,ids,seat)
 }
 const canvas=h('canvas',{class:'throw-pair',aria:{hidden:'true'}})
 const caption=roll.total===12?'六六大顺 · 直达特殊格':roll.doubles?'双点 · 再行动一次':''
 const score=I('toss-result',I('toss-number',String(roll.total)),I('points','点'),caption?I('toss-caption',caption):null)
 const live=h('div',{class:'roll-read',role:'status',aria:{label:roll.d1+' 加 '+roll.d2+'，共 '+roll.total+' 点'+caption}},
  canvas,score)
 const skip=B('fast-forward',['跳过',icon('next')],()=>cancel.abort())
 const layer=D('journey'+(quiet?' still':''),live,skip)
 board.querySelector('.garden-inset').append(layer)
 // Restore at the new seat immediately in reduced motion. The result is
 // visible for a short beat, without any path, spin, or light flashes.
 const arrive=()=>{
  if(state){
   // During the two-second landing pause the old board is still mounted.
   // Show the same fee, seats and labels as the already settled state.
   const oldStop=tiles.findIndex(t=>t.classList.contains('last-stop'))
   const changed=new Set([start,leg.landing,end])
   if(oldStop>=0)changed.add(oldStop)
   for(const n of changed)updateTile(tiles[n],state,n,n===end?seat:null)
   for(const p of state.players){
    const row=root.querySelector('.roster-row.c'+p.seat+' .love .hearts')
    if(row&&row.textContent!==String(p.love))row.replaceWith(heart(p.love))
   }
   root.querySelector('.play-action .turn-name .hearts')?.replaceWith(heart(state.players[seat].love))
  }else placeMover(end,true)
  const position=root.querySelector('.play-action .location')
  if(position){
   position.title=BOARD[end].name
   position.lastElementChild.textContent=num(end)+' '+label[end]
  }
  const row=root.querySelector('.roster-row.c'+seat+' .position')
  if(row)row.textContent=num(end)+' · '+label[end]
  const dest=tiles[end]
  dest.classList.add('lit','arrive')
  if(!quiet)for(let i=0;i<12;i++)dest.append(h('b',{class:'ray',vars:{a:(i*30)+'deg'}}))
 }
 const rolling=throwPair(canvas,roll,quiet,signal,audio)
 if(!quiet)audio.play('toss')
 if(!rolling)canvas.replaceWith(dicePair(roll))
 else if(!await rolling)return
 live.classList.add('settled')
 button?.replaceChildren(dicePair(roll),I('',roll.total+' 点'))
 if(quiet){
  placeMover(start,false);arrive()
  if(!await pause(pace.stillDice,signal))return
  live.remove()
  layer.classList.add('moving')
  await pause(pace.landing-pace.stillDice,signal)
  return
 }
 if(!await pause(510,signal))return
 live.classList.add('gone')
 layer.classList.add('moving')
 if(!await walk(board,tiles,leg,signal,audio,placeMover,rate))return
 arrive()
 audio.play('land')
 await pause(pace.landing,signal)
}
export function medalRain(){
 return D('medal-rain',...Array.from({length:42},(_,i)=>h('i',{vars:{x:(i*47%100)+'%',delay:(i%9*.12)+'s',spin:(i%2?480:-520)+'deg',drift:((i*29%130)-65)+'px'}})))
}
