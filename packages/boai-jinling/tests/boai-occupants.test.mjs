import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, applyAction, project } from '../public/app/games/boai/engine.js'
import { route } from '../public/app/games/boai/effects.js'

test('事件后归零需先到事件指定格，再到救济格，联机与同屏重放一致',()=>{
 for (const [card,stop] of [['EV-008',29],['EV-024',0]]) {
  const s=createGame({playerCount:7,seed:5})
  s.players[0].love=2
  s.decks.events=[card]
  for(const p of s.players.slice(1))p.position=16
  const {state:next,error}=applyAction(s,{type:'roll'})
  assert.ifError(error)
  assert.equal(next.players[0].position,16)
  assert.equal(next.players[0].love,3)
  const leg=route(s,next)
  assert.deepEqual(leg.path.map(p=>p.index),[1,2,3,4,5,6,7,8,stop,16])
  assert.deepEqual(leg.path.filter(p=>p.jump).map(p=>p.index),[stop,16])
  assert.equal(leg.landing,8)
  assert.equal(leg.end,16)
  for(const seat of [0,6])assert.deepEqual(route(project(s,seat),project(next,seat)),leg)
 }
})

test('不重放重连前已结束的掷骰，连掷只重放当前动作的步数',()=>{
 const s=createGame({playerCount:3,seed:3})
 s.players[0].position=5
 let after=applyAction(s,{type:'roll'}).state
 assert.equal(after.players[0].position,11)
 const next=applyAction(after,{type:'continue'}).state
 next.rngState=createGame({seed:2}).rngState
 after=applyAction(next,{type:'roll'}).state
 assert.equal(route(s,after),null)
 assert.deepEqual(route(next,after).path.map(p=>p.index),[12,13,14,15,16])
 assert.equal(route(next,after).event,null)
})

test('事件返回出发格仍走完整路线，4 人和 7 人同格编号顺序不变',()=>{
 for(const playerCount of [4,7]){
  const s=createGame({playerCount,seed:10})
  s.decks.events=['EV-021']
  const {state:next,error}=applyAction(s,{type:'roll'})
  assert.ifError(error)
  const leg=route(s,next)
  assert.equal(leg.start,0)
  assert.equal(leg.end,0)
  assert.equal(leg.landing,8)
  assert.equal(leg.event.id,'EV-021')
  assert.deepEqual(leg.path.map(p=>p.index),[1,2,3,4,5,6,7,8,0])
  assert.deepEqual(next.players.filter(p=>p.position===0).map(p=>p.seat),s.players.map(p=>p.seat))
 }
})
