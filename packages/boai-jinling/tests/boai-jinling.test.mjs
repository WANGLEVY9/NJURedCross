/* global console, structuredClone */
import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD, createGame, applyAction, project, actorSeat, actionOptions } from '../public/app/games/boai/engine.js'
import {QUESTION_BY_ID} from '../public/app/games/boai/data.js'
import {xy,label,landmark} from '../public/app/games/boai/table.js'
import {route} from '../public/app/games/boai/effects.js'
import {diePose,settleAt,facePoints} from '../public/app/games/boai/toss.js'
const seats=n=>createGame({playerCount:n,seed:777,orderRoll:true})
const first=s=>s.players[s.turn]
test('36 格连成闭合外圈，18 和 19 号格分开，名称与状态说明齐全',()=>{
 const s=seats(7),placed=new Set()
 assert.equal(BOARD.length,36)
 for(const t of BOARD){
  const [x,y]=xy(t.index),[u,v]=xy((t.index+1)%BOARD.length)
  assert.equal(Math.abs(x-u)+Math.abs(y-v),1)
  assert([x,y].some(a=>a===0||a===9))
  assert([x,y].every(a=>a>=0&&a<=9))
  placed.add(x+'-'+y)
  assert.ok(label[t.index]&&landmark(t,s.facilities[t.index],first(s)))
 }
 assert.equal(placed.size,36)
 assert.deepEqual(xy(18),[0,0]);assert.deepEqual(xy(19),[1,0])
 assert.equal(BOARD.filter(t=>t.kind==='facility').length,22)
})
test('额外步数、跨过起点、双六和事件转移的视觉路线与规则结算一致',()=>{
 const s=seats(4)
 for(const t of BOARD){
  first(s).position=t.index
  for(let d1=1;d1<=6;d1++)for(let d2=1;d2<=6;d2++){
   first(s).extraSteps=(d1+d2)%4
   let end=t.index
   if(d1+d2===12)do{end=(end+1)%36}while(!['start','special'].includes(BOARD[end].kind))
   else end=(t.index+d1+d2+first(s).extraSteps)%36
   const a=structuredClone(s)
   first(a).position=end
   a.lastRoll={d1,d2,total:d1+d2,doubles:d1===d2}
   const r=route(s,a)
   assert.equal(r.path.at(-1).index,end)
   assert.equal(r.path.length,d1+d2===12?1:d1+d2+first(s).extraSteps)
   if(d1+d2===12)assert.equal(r.path[0].jump,true)
   else r.path.forEach((p,j)=>assert.equal(p.index,(t.index+j+1)%36))
  }
 }
})
function decision(s,i){
 const q=s.pending
 if(!q)return {type:actionOptions(s).includes('safetyNet')&&i%7===0?'safetyNet':'roll'}
 if(q.kind==='info')return{type:'continue'}
 if(q.kind==='target')return{type:'target',target:s.players.find(p=>!p.retired&&p.id!==q.actor).seat}
 if(q.kind==='choose'||q.kind==='choice')return{type:'choose',optionId:i%3?'answer':'pay'}
 if(q.kind==='promote')return{type:'promote',tile:q.candidates[0]}
 const a=QUESTION_BY_ID[q.questionId]
 const idx=a.kind==='single'?a.answer.trim().toUpperCase().charCodeAt(0)-65:0
 return{type:'answer',optionId:q.questionKind==='single'?String((idx+(i%7===0?1:0))%a.options.length):i%7===0?'wrong':'correct'}
}
test('连续对局中只重放掷骰，答题、转正与确认不重复走格，联机视图不暴露牌堆',()=>{
 const stats={roll:0,answer:0,double:0,sixes:0,event:0,redirect:0,complete:0}
 const visited=new Set()
 for(const n of [3,4,5,6,7]){
  for(const seed of [1,9,47]){
   let s=createGame({playerCount:n,orderRoll:true,seed})
   for(let i=1;i<=1600&&s.phase!=='over';i++){
    const a=decision(s,i)
    const result=applyAction(s,a)
    assert.ifError(result.error)
    const next=result.state, proj=project(next,actorSeat(next))
    assert(!('rngState'in proj)&&!('decks'in proj)&&!proj.pending?.questionId)
    const leg=route(s,next)
    if(a.type==='roll'&&next.lastRoll){
     stats.roll++
     assert(leg)
     visited.add(leg.landing)
     if(leg.roll.doubles)stats.double++
     if(leg.roll.total===12)stats.sixes++
     if(leg.landing!==leg.end){stats.redirect++;assert(leg.path.at(-1).jump)}
     if(leg.event)stats.event++
     assert.equal(leg.path.at(-1).index,next.players[s.turn].position)
     assert.deepEqual(leg,route(project(s,0),project(next,0)))
    }else{
     if(a.type==='answer')stats.answer++
     assert.equal(leg,null)
    }
    s=next
   }
   if(s.phase==='over')stats.complete++
  }
 }
 console.log('行进回放测试',stats,'所有落点',visited.size)
 assert.equal(stats.complete,15)
 assert.equal(visited.size,36)
 assert(stats.roll>100&&stats.answer>10&&stats.double>0&&stats.sixes>0&&stats.event&&stats.redirect)
})
test('双骰 36 种组合的投影始终分离，落定的朝上点数与掷骰结果一致',()=>{
 const edge=(p,i)=>p.size*(.13+.37*p.axes.reduce((a,v)=>a+Math.abs(v[i]),0))
 for(let t=0;t<=settleAt;t+=2)for(let n=1;n<=6;n++)for(let m=1;m<=6;m++){
  const a=diePose(t,0,n),b=diePose(t,1,m)
  assert(b.x-a.x>edge(a,0)+edge(b,0))
  for(const [p,value] of [[a,n],[b,m]]){
   assert(p.center-edge(p,1)>0&&p.center+edge(p,1)<248)
   assert(p.x-edge(p,0)>0&&p.x+edge(p,0)<460)
   if(t===settleAt){
    const top=p.planes.find(f=>f.normal[2]>.92)
    assert.equal(top.n+1,value)
    assert.equal(facePoints[top.n].length,value)
    assert.equal(p.lift,0)
   }
  }
 }
})
