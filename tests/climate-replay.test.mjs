import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, firstNightAction, endFirstNight, flipWeather, threshold, nominate, ballotOpen,
  setVotes, resolveVote, startRunoff, finishDay, NIGHT_ORDER, nightAction, nightActor, dawn } from '../public/app/games/climate/engine.js';
import { saveSession, readSession, publicFrame } from '../public/app/games/climate/session.js';

// Both paths use the actual shuffled decks. Read back a fresh copy at every checkpoint.
function paired(t,playerCount,seed){
  let raw;
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{
    setItem:(_,v)=>{raw=v;},getItem:()=>raw,
  }});
  t.after(()=>delete globalThis.sessionStorage);
  const config={playerCount,seed,scriptId:'blackout',useHoarder:true};
  const live=createGame(config);
  let resumed=createGame(config);
  function run(action,{draft={},repeat=false}={}){
    for(const g of [live,resumed]){
      action(g);
      if(repeat){
        const before=structuredClone(g);
        action(g);
        assert.deepEqual(g,before,'重复操作改变了局面或追加了日志');
      }
    }
    const data={...config,game:resumed,fnPick:{},voteDraft:{},nomFrom:null,nomTo:null,
      targetDraft:null,targetDraft2:null,evacTarget:null,partnerTarget:null,
      progress:{first:resumed.day?5:0,dealtSeats:playerCount,lastSummary:null},...draft};
    saveSession(data);
    const restored=readSession();
    assert.deepEqual(restored,data);
    resumed=restored.game;
    assert.deepEqual(resumed,live);
    assert.deepEqual(publicFrame(resumed),publicFrame(live));
  }
  return {g:live,run};
}

for (const [n,seed] of [[5,48],[13,9]]){
  test(n+' 人同种子连续局与逐步恢复局相同，平票复投、寒潮次日、山洪门槛、重复结算直到终局',t=>{
    const {g,run}=paired(t,n,seed);
    const once={repeat:true};
    const entries=(kind,day)=>g.log.filter(x=>x.kind===kind&&(day==null||day===x.day));
    const votes=k=>Object.fromEntries(g.players.filter(p=>!p.left).map((p,i)=>[p.id,i<k?'s1':'abstain']));
    const ballots=(day,expected)=>{
      assert.equal(threshold(g),expected);
      run(s=>nominate(s,'s0','s1'),once);
      run(s=>nominate(s,'s1','s0'),once);
      run(()=>{},{draft:{voteDraft:{s0:'s1',s1:'s0'}}});
      run(s=>resolveVote(setVotes(s,{s0:'s1',s1:'s0'})),once);
      assert.deepEqual(g.dayState.result.tied,['s1','s0']);
      assert.equal(g.dayState.result.need,expected);
      assert.equal(g.dayState.result.executed,null);
      run(startRunoff,once);
      assert.deepEqual(g.dayState.votes,{});
      assert.equal(threshold(g,2),expected);
      run(()=>{},{draft:{voteDraft:votes(expected-1)}});
      const finalVotes=votes(day===5?expected:expected-1);
      run(s=>resolveVote(setVotes(s,finalVotes)),once);
      assert.equal(g.dayState.result.need,expected);
      assert.equal(g.dayState.result.round,2);
      assert.equal(g.dayState.result.executed,day===5?'s1':null);
      assert.equal(entries('vote',day).length,3);
    };
    assert.equal(g.leader,'s2');
    assert.deepEqual(g.weather.deck.slice(0,7),['rainstorm','thunderstorm','coldwave','shower','flood','heatwave','typhoon']);
    run(s=>firstNightAction(s,{type:'puppeteerFirst',targetId:'s0',targetId2:'s3'}),once);
    run(endFirstNight,once);
    for(let day=1;day<=7;day++){
      assert.equal(g.day,day);
      assert.equal(g.dayState.noNominate,day===4);
      run(flipWeather,once);
      assert.equal(g.dayState.noNominate,day===4);
      if(day===1)ballots(day,Math.ceil(n/2));
      if(day===4){
        const before=structuredClone(g);
        assert.equal(ballotOpen(g),false);
        run(s=>{nominate(s,'s0','s1');resolveVote(setVotes(s,{s0:'s1'}));startRunoff(s);});
        assert.deepEqual(g,before);
      }
      if(day===5)ballots(day,Math.max(2,Math.ceil(n/2)-1));
      if(day===6&&n===5){
        run(s=>nominate(s,'s0',s.leader),once);
        run(s=>resolveVote(setVotes(s,{s0:'s2',s3:'s2'})),once);
        assert.equal(g.winner,'community');
        assert.equal(g.resilience,2);
        assert.equal(entries('summary',day).length,0);
        run(finishDay,once);
        break;
      }
      run(finishDay,once);
      assert.equal(entries('summary',day).length,1);
      assert.equal(g.resilience,[3,3,3,3,2,1,0][day-1]);
      assert.deepEqual(g.players.filter(p=>p.left).map(p=>p.seat),day<5?[]:[2]);
      if(day===7){assert.equal(g.winner,'evil');break;}
      assert.equal(g.phase,'night');
      for(const [i,{key}] of NIGHT_ORDER.entries()){
        assert.equal(g.step,i);
        if(key==='dawn')break;
        const actorId=nightActor(g,key)?.id;
        if(day===2&&key==='guardian'){
          run(()=>{},{draft:{targetDraft:'s0',targetDraft2:'s3'}});
          run(s=>nightAction(s,{type:key,actorId,targetId:'s0',targetId2:'s3'}));
          assert.deepEqual(g.night.guarded,['s0','s3']);
        }else if(day===2&&key==='leader'){
          run(s=>nightAction(s,{type:key,actorId,choice:'convert',targetId:'s0'}));
          assert.equal(g.night.leaderAction.blocked,true);
        }else if(day===4&&n===13&&key==='stationchief'){
          run(s=>nightAction(s,{type:key,actorId,targetId:'s0',targetId2:'s3'}));
          assert.equal(g.dayState.postponed.length,1);
        }else run(s=>nightAction(s,{type:'ack'}));
      }
      run(dawn,once);
      if(day===2)assert.equal(g.resilience,4);
    }
    assert.equal(entries('win').length,1);
    assert.equal(entries('death').length,n===5?2:1);
    assert.equal(entries('summary').length,n===5?5:7);
    assert.equal(g.log.filter(l=>l.text.includes('阵雨延迟交付')).length,n===5?0:1);
    assert.deepEqual(g.players.filter(p=>p.left).map(p=>p.seat),n===5?[2,3]:[2]);
    assert.equal(publicFrame(g).identities,undefined);
    assert.equal(publicFrame(g,true).identities.length,n);
  });
}

test('守护在黎明首次升到 4 时只给协调员一次奇偶提示，恢复或继续结算都不重发',t=>{
  const {g,run}=paired(t,5,48);
  run(endFirstNight);run(flipWeather);run(finishDay);
  while(NIGHT_ORDER[g.step].key!=='guardian')run(s=>nightAction(s,{type:'ack'}));
  run(s=>nightAction(s,{type:'guardian',actorId:'s4',targetId:'s0'}));
  run(s=>nightAction(s,{type:'ack'}));
  run(s=>nightAction(s,{type:'leader',actorId:'s2',choice:'convert',targetId:'s0'}));
  run(dawn,{repeat:true});
  assert.equal(g.resilience,4);
  assert.match(g.intel4,/奇数/);
  assert.doesNotMatch(JSON.stringify(publicFrame(g)),/奇数|首领/);
  run(flipWeather); run(finishDay,{repeat:true});
  assert.equal(g.log.filter(l=>l.kind==='intel').length,1);
});
