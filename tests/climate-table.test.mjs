import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, endFirstNight, finishDay, flipWeather } from '../public/app/games/climate/engine.js';
import { tableFrame, sampleFrame, sceneCount } from '../public/app/games/climate/preview/frame.js';

for(const playerCount of [5,13]){
  test(playerCount+' 人观测桌只接收公开信息，夜里更改离队、行动和日志不影响桌面',()=>{
    const g=createGame({playerCount,seed:9,scriptId:'blackout'});
    const first=tableFrame(g,true);
    assert.deepEqual(first,{title:'首夜',count:playerCount,weather:null,resilience:3,night:true,
      over:false,left:null,noVote:false,ballot:null});
    endFirstNight(g);flipWeather(g);
    const day=tableFrame(g);
    assert.deepEqual(day.left,[]);
    finishDay(g);
    const night=tableFrame(g);
    g.step=8;
    g.players[0].left=true;g.players[0].leftDay=g.day;g.players[0].leftReason='convert';
    g.players[1].name='PRIVATE-CANARY';g.secret.extra='PRIVATE-CANARY';
    g.log.push({text:'PRIVATE-CANARY'});
    g.dayState.votes={s1:'s0'};g.night.guarded=['s0'];
    assert.deepEqual(tableFrame(g,true),night);
    g.winner='community';
    const end=tableFrame(g);
    assert.equal(end.title,'社区阵营获胜');
    assert.deepEqual(tableFrame(g,'true'),end);
    assert.ok(!JSON.stringify(end).includes('PRIVATE-CANARY'));
    assert.equal(tableFrame(g,true).identities.length,playerCount);
    assert.deepEqual(tableFrame(g),end);
  });
}
test('公开表决桌只显示轮次、最高票、平票与已离队座号',()=>{
  const g=createGame({playerCount:13,seed:9,scriptId:'blackout'});
  endFirstNight(g);flipWeather(g);
  g.players[1].left=true;
  g.dayState.result={round:2,top:6,tied:['s1'],executed:'s1',tally:{s1:6,s0:3},voter:'PRIVATE-CANARY'};
  const frame=tableFrame(g);
  assert.deepEqual(frame.ballot,{round:2,top:6,tie:false,out:2});
  assert.deepEqual(frame.left,[2]);
  assert.ok(!JSON.stringify(frame).includes('PRIVATE-CANARY'));
});
test('5 到 13 人样桌不创建玩家身份、投票明细或对局记录',()=>{
  for(let n=5;n<=13;n++)for(let scene=0;scene<sceneCount;scene++){
    const sample=sampleFrame(n,scene);
    assert.equal(sample.count,n);
    assert.doesNotMatch(JSON.stringify(sample),/players|identities|role|target|secret|session|log|seed|tally/);
    if(sample.left)assert.ok(sample.left.every(i=>i>0&&i<=n));
  }
});
