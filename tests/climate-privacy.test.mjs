import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, endFirstNight, flipWeather, finishDay, project } from '../public/app/games/climate/engine.js';
import { handFrame, publicFrame, saveSession, readSession, clearSession, hasSession } from '../public/app/games/climate/session.js';

function memory(t) {
  const map = new Map([['other', 'preserve']]);
  Object.defineProperty(globalThis, 'sessionStorage', { configurable:true, value:{
    getItem:k=>map.get(k) ?? null, setItem:(k,v)=>map.set(k,v), removeItem:k=>map.delete(k),
  }});
  t.after(()=>delete globalThis.sessionStorage);
  return map;
}
function record(game) {
  return { game, seed:game.seed, playerCount:game.playerCount, scriptId:game.scriptId, useHoarder:true,
    voteDraft:{}, fnPick:{}, targetDraft:null, targetDraft2:null, nomFrom:null, nomTo:null,
    evacTarget:null, partnerTarget:null, progress:{first:0, lastSummary:null, dealtSeats:0} };
}

for (const [playerCount,seed,mask] of [[6,3,'stationchief'],[11,1,'empath']]) {
  test(playerCount+' 人传牌只展示指定假面，刷新不会恢复翻开状态或揭晓权限', t=>{
    const map = memory(t);
    const g = createGame({playerCount,seed,scriptId:'thunderfall',useHoarder:true});
    const i = g.players.findIndex(p=>p.role==='intern');
    assert.ok(i>=0);
    const d = record(g);
    d.progress.dealtSeats = i;
    saveSession({...d, screen:'identity', revealed:true, popup:'history'});
    const restored = readSession();
    assert.deepEqual(restored,d);
    const seat = {seat:i+1,total:playerCount};
    assert.deepEqual(handFrame(restored.game,i),seat);
    assert.deepEqual(handFrame(restored.game,i,'yes'),seat);
    assert.deepEqual(handFrame(restored.game,i,true),{...seat,role:mask});
    assert.equal(project(g,g.players[i].id).players[i].role,mask);
    assert.deepEqual(handFrame(g,i+1),{seat:i+2,total:playerCount});
    g.players[i].displayRole='intern';
    assert.equal(handFrame(g,i,true),null);
    clearSession();
    assert.equal(hasSession(),false);
    assert.deepEqual([...map],[['other','preserve']]);
  });
}

for(const playerCount of [5,13]){
  test(playerCount+' 人公开字段只含阶段、天气、韧性、已公布离队与表决汇总，揭晓须再次确认',()=>{
    const g=createGame({playerCount,seed:48,scriptId:'blackout'});
    const hidden='PRIVATE-CANARY';
    g.players[0].name=hidden;
    g.log.push({day:0,phase:'firstNight',text:hidden});
    g.secret.extra=hidden;
    g.dayState.votes={s1:'s0'};
    assert.deepEqual(publicFrame(g,true),{title:'首夜',rows:['社区韧性 3 / 4'],weather:null});
    endFirstNight(g);flipWeather(g);
    assert.deepEqual(publicFrame(g),{title:'第 1 天',rows:['社区韧性 3 / 4','天气 · 暴雨蓝色预警','累计离队 · 暂无'],weather:'rainstorm'});
    finishDay(g);
    const before=publicFrame(g);
    g.players[0].left=true; g.players[0].leftDay=1; g.players[0].leftReason='convert'; g.step=7;
    assert.deepEqual(publicFrame(g,true),before);
    g.winReason=hidden;
    for (const winner of ['evil','community']){
      g.winner=winner;
      for(const confirm of [false,0,1,'true',null,undefined])assert.equal(publicFrame(g,confirm).identities,undefined);
      const frame=publicFrame(g,true);
      assert.deepEqual(frame.identities,g.players.map(p=>({seat:p.seat,role:p.role})));
      assert.ok(!JSON.stringify(frame).includes(hidden));
      assert.equal(publicFrame(g).identities,undefined);
    }
    g.winner='invalid';
    assert.equal(publicFrame(g,true).identities,undefined);
  });
}

test('缺失的玩家视角不能按主持人返回秘密记录',()=>{
  const g=createGame({playerCount:5});
  assert.deepEqual(project(g),g);
  for(const view of [null,undefined,'',false,'unknown']){
    const out=project(g,view);
    assert.deepEqual(out.log,[]);
    assert.equal(out.secret,undefined);
    assert.ok(out.players.every(p=>p.role===null));
  }
});

test('损坏恢复记录在返回主持页前拒绝，清除不影响其他标签数据',t=>{
  const map=memory(t);
  const d=record(createGame({playerCount:13,seed:9,scriptId:'blackout'}));
  for (const [field,mutate] of [
    ['种子不一致',s=>s.seed++],['空日志',s=>s.game.log=[]],
    ['错误天气类型',s=>s.game.weather.current=['flood']],
    ['伪造可表决状态',s=>s.game.dayState.noNominate='false'],
    ['伪造次日标志',s=>s.game.weather.nextDayNoNominate=1],
    ['不存在的上夜目标',s=>s.game.night.guardedPrev=['s14']],
    ['错误标记名单',s=>s.game.night.markedPrev='s1'],
    ['首夜草稿失效',s=>s.fnPick.disruptor='s22'],
    ['异常牌面',s=>s.game.players[0].displayRole=[s.game.players[0].role]],
  ]){
    const copy=structuredClone(d);mutate(copy);saveSession(copy);
    assert.throws(readSession, /记录已损坏/,field);
  }
  clearSession();
  assert.deepEqual([...map],[['other','preserve']]);
});
