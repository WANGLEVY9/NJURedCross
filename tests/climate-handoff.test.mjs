import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, endFirstNight, SCRIPTS } from '../public/app/games/climate/engine.js';
import { handFrame, saveSession, readSession, publicFrame } from '../public/app/games/climate/session.js';

function record(game, dealtSeats){
  return { game, seed:game.seed, playerCount:game.playerCount, scriptId:game.scriptId, useHoarder:true,
    voteDraft:{}, fnPick:{}, targetDraft:null,targetDraft2:null,nomFrom:null,nomTo:null,evacTarget:null,
    partnerTarget:null, progress:{ first:0, lastSummary:null, dealtSeats } };
}
function storage(t){
  let value=null;
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:()=>value,setItem:(_,v)=>{value=v;}}});
  t.after(()=>delete globalThis.sessionStorage);
}
test('逐人看牌按座号隔离，实习生只收到假面，盖牌与终点不含身份',t=>{
  storage(t);
  let masks=0;
  for(const scriptId of Object.keys(SCRIPTS))for(let n=5;n<=13;n++){
    const g=createGame({seed:17,playerCount:n,scriptId,useHoarder:true});
    for(const [i,p] of g.players.entries()){
      assert.deepEqual(handFrame(g,i),{seat:i+1,total:n});
      assert.deepEqual(handFrame(g,i,true),{seat:i+1,total:n,role:p.displayRole});
      if(p.role==='intern'){masks++;assert.notEqual(handFrame(g,i,true).role,'intern');}
      saveSession(record(g,i));const restored=readSession();
      assert.deepEqual(handFrame(restored.game,restored.progress.dealtSeats),{seat:i+1,total:n});
    }
    assert.deepEqual(handFrame(g,n,true),{seat:null,total:n});
    for(const i of [null,1.5,-1,n+1])assert.equal(handFrame(g,i,true),null);
    assert.equal(publicFrame(g,true).identities,undefined);
    endFirstNight(g);assert.equal(handFrame(g,0,true),null);
  }
  assert.ok(masks>0);
});
test('旧记录可恢复，越界交接、人数不一致及错误显示身份都不能打开',t=>{
  storage(t);
  const d=record(createGame({playerCount:13,seed:12}),0);
  delete d.progress.dealtSeats;saveSession(d);assert.deepEqual(readSession(),d);
  for(const change of [s=>s.progress.dealtSeats=14,s=>s.progress.dealtSeats=-1,s=>s.playerCount=5,
    s=>s.game.players[0].displayRole=s.game.players[0].role==='guardian'?'empath':'guardian']){
    const copy=structuredClone(d);change(copy);saveSession(copy);assert.throws(readSession);
  }
});
