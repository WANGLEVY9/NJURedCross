import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, firstNightAction, endFirstNight, flipWeather, finishDay, nightAction,
  dawn, nightActor, nightStepInfo, setPartner, eliminate, nominate, setVotes, resolveVote,
  project, NIGHT_ORDER, ROLES, CATEGORY, SCRIPTS} from '../public/app/games/climate/engine.js';
import {publicFrame,saveSession,readSession} from '../public/app/games/climate/session.js';

const idx = key => NIGHT_ORDER.findIndex(item=>item.key === key);
function fixture(ids, phase='night', weather='cloudy') {
  const g=createGame({playerCount:ids.length, seed:7});
  g.players.forEach((p,i)=>{
    p.role=p.displayRole=ids[i];p.team=CATEGORY[ROLES[p.role].category].team;
  });
  g.phase=phase;g.day=phase==='firstNight'?0:1;
  const last=g.players.at(-1);
  g.leader=last.id;g.leaderType=last.role;g.weather.current=weather;
  g.secret.internSeat=null;g.secret.internMask=null;
  g.night.markedPrev=[];
  return g;
}
function act(g,key,params={}) {
  g.step=idx(key);
  const agent=nightActor(g,key);
  return nightAction(g,{type:key,actorId:agent?.id,...params});
}
function assertStable(game,mutation) {
  const before=structuredClone(game);
  mutation(game);
  assert.deepEqual(game,before);
}
test('每日上午限翻一次，首波预警牌用完仍从六张中洗回',()=>{
  const g=createGame();endFirstNight(g);
  for(let i=0;i<17;i++){
    flipWeather(g);
    assert.ok(SCRIPTS.firstWave.weatherPool.includes(g.weather.current));
    assertStable(g,flipWeather);
    g.resilience=4;finishDay(g);dawn(g);
  }
});
test('首夜目标相同、包含推手本人或重复执行都不生效',()=>{
  const g=fixture(['puppeteer','observer','empath','evaluator','panicseed'],'firstNight');
  const check=(a,b)=>firstNightAction(g,{type:'puppeteerFirst',targetId:a,targetId2:b});
  assertStable(g,()=>check('s0','s1'));
  assertStable(g,()=>check('s1','s1'));
  check('s1','s2');assert.match(g.log.at(-1).text,/推手首夜查验/);
  assertStable(g,()=>check('s1','s3'));
});
test('台风保留抢修，恢复社区动作，灾谣即使被抢修仍受台风和暴雨限制',()=>{
  const g=fixture(['repairer','disruptor','puppeteer','empath','preacher','guardian','thunder'],'night','typhoon');
  act(g,'repairer');assert.equal(g.night.repairUsed,true);
  for(const key of ['disruptor','puppeteer','intel','leader']){
    g.step=idx(key);assert.equal(nightStepInfo(g).cancelled,true);
    assertStable(g,()=>act(g,key,{targetId:'s0'}));
  }
  act(g,'guardian',{targetId:'s3'});assert.deepEqual(g.night.guarded,['s3']);
  g.weather.current='rainstorm';g.step=idx('disruptor');
  assertStable(g,()=>act(g,'disruptor',{targetId:'s5'}));
});
test('阵雨查验照常推进，黎明保留结果，次日结算只交付一次',()=>{
  const g=fixture(['empath','stationchief','preacher','guardian','panicseed'],'night','shower');
  act(g,'empath');assert.equal(g.step,idx('empath')+1);
  act(g,'stationchief',{targetId:'s2',targetId2:'s4'});
  assert.equal(g.dayState.postponed.length,2);assert.equal(g.log.at(-1).kind,'pending');
  assert.doesNotMatch(g.log.at(-1).text,/站长|共情者/);
  dawn(g);assert.equal(g.dayState.postponed.length,2);
  flipWeather(g);finishDay(g);assertStable(g,finishDay);
  assert.equal(g.log.filter(l=>l.text.includes('阵雨延迟交付')).length,2);
  assert.equal(g.dayState.postponed.length,0);
});
test('推手必须完整提交所有其他在场席位的推断，每人只计一次',()=>{
  const g=fixture(['puppeteer','observer','evaluator','guardian','panicseed']);
  const list=g.players.slice(1).map(({id,role})=>({id,role}));
  g.step=idx('intel');
  for(const guess of [[],list.slice(1),[...list.slice(1),list[2]],[...list,{id:'s0',role:'puppeteer'}]]){
    assertStable(g,()=>act(g,'intel',{guess}));
  }
  const wrong=structuredClone(g);act(wrong,'intel',{guess:[{...list[0],role:'broker'},...list.slice(1)]});
  assert.equal(wrong.night.intelSubmitted,true);assert.equal(wrong.pusherQualified,false);
  act(g,'intel',{guess:list});assert.equal(g.pusherQualified,true);
});
test('闷雷被守护拦下仍记本夜目标，黎明奖励仅一次，次夜禁连选',()=>{
  const g=fixture(['guardian','empath','reinforce','observer','thunder']);
  act(g,'reinforce',{targetId:'s1'});act(g,'guardian',{targetId:'s3'});
  act(g,'leader',{targetId:'s3',choice:'mark'});assert.equal(g.players[3].marked,false);
  dawn(g);assert.equal(g.resilience,4);assertStable(g,dawn);
  flipWeather(g);finishDay(g);
  assert.deepEqual(g.night.guardedPrev,['s3']);assert.equal(g.night.reinforcedPrev,'s1');
  for(const [key,id] of [['reinforce','s1'],['guardian','s3'],['leader','s3']]){
    g.step=idx(key);assertStable(g,()=>act(g,key,{targetId:id,choice:'mark'}));
  }
  act(g,'reinforce',{targetId:'s3'});assert.equal(g.night.reinforcedTarget,'s3');
});
test('首轮即使平票也锁定，禁止反复提交或重复登记结对，次日解除',()=>{
  const g=fixture(['vagrant','observer','evaluator','empath','panicseed'],'day');
  setPartner(g,'s0','s2');assertStable(g,()=>setPartner(g,'s0','s1'));
  nominate(g,'s1','s2');nominate(g,'s2','s1');
  resolveVote(setVotes(g,{s1:'s2',s2:'s1'}));
  assertStable(g,()=>resolveVote(setVotes(g,{s3:'s1'})));
  finishDay(g);dawn(g);assert.equal(g.players[0].claims.partner,undefined);
});
test('失能大使离队前检查能力，首次处决不再追扣',()=>{
  const g=fixture(['ambassador','empath','observer','guardian','panicseed'],'day');
  g.players[0].poisoned=true;eliminate(g,'s0','day');finishDay(g);
  assert.equal(g.resilience,3);assert.equal(g.players[0].ambassadorLoss,undefined);
});
test('继任恐慌之种不能再自爆，闷雷不能用蛊惑替代标记',()=>{
  const g=fixture(['broker','empath','observer','guardian','evaluator','panicseed']);
  eliminate(g,g.leader);g.step=idx('leader');
  assert.equal(g.leader,'s0');assertStable(g,()=>act(g,'leader',{choice:'bomb'}));
  const h=fixture(['empath','observer','guardian','evaluator','thunder']);
  h.step=idx('leader');assertStable(h,()=>act(h,'leader',{choice:'convert',targetId:'s0'}));
});
test('实习生只看假面，公开画面和座位投影无上下文和其他玩家身份',()=>{
  const g=fixture(['intern','guardian','empath','observer','panicseed']);
  g.secret.internSeat='s0';g.secret.internMask='stationchief';g.players[0].displayRole='stationchief';
  act(g,'stationchief',{targetId:'s1',targetId2:'s2'});assert.match(g.log.at(-1).text,/模拟回复/);
  const view=project(g,'s0');assert.equal(view.players[0].role,'stationchief');
  assert.doesNotMatch(JSON.stringify(view),/intern|empath|guardian|panicseed|secret|guarded|dayState/);
  assert.equal(publicFrame(g,true).identities,undefined);
  g.winner='community';assert.equal(publicFrame(g).identities,undefined);
  const reveal=publicFrame(g,true);
  assert.deepEqual(reveal.identities[0],{seat:1,role:'intern'});
  assert.doesNotMatch(JSON.stringify(reveal),/log|secret|dayState|模型|模拟回复/);
  assertStable(g,dawn);
});
test('心理师跳过用尽能力，下一普通夜开始只可发动一次',()=>{
  const g=fixture(['psychologist','stationchief','guardian','observer','reviewer','panicseed']);
  g.players[1].uses.stationchief=2;g.players[1].left=true;g.players[2].left=true;
  act(g,'psychologist');assert.equal(g.players[0].inherited.id,'guardian');assert.equal(nightActor(g,'guardian'),undefined);
  dawn(g);assert.equal(nightActor(g,'guardian'),undefined);flipWeather(g);finishDay(g);
  assert.equal(nightActor(g,'guardian').id,'s0');act(g,'guardian',{targetId:'s3'});
  assert.equal(g.players[0].uses.inherited,1);assert.equal(nightActor(g,'guardian'),undefined);
});
test('拒绝越界首夜进度、异常席位、票据、伪造角色和结算快照',t=>{
  const map=new Map();
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}});
  t.after(()=>delete globalThis.sessionStorage);
  const game=createGame({seed:2});
  const d={game,seed:2,playerCount:8,scriptId:'firstWave',useHoarder:true,targetDraft:null,targetDraft2:null,evacTarget:null,partnerTarget:null,nomFrom:null,nomTo:null,voteDraft:{},fnPick:{},progress:{first:2,lastSummary:null}};
  saveSession(d);assert.deepEqual(readSession(),d);
  for(const mutation of [s=>s.progress.first=6,s=>s.game.players[0].seat=12,s=>s.voteDraft.s0='s93',
    s=>s.game.players[0].role='constructor',s=>s.game.dayState.result={},s=>s.progress.lastSummary={lines:false}]){
    const copy=structuredClone(d);mutation(copy);saveSession(copy);assert.throws(readSession);
  }
});
