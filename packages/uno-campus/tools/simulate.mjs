// Deterministic integration exercise. AI randomness is isolated to this process.
import assert from 'node:assert/strict';
import {createGame,rankingOf,createDeck} from '../public/app/games/uno/engine.js';
import {aiAction,tableChange} from '../public/app/games/uno/gameplay.js';

const runs=Number(process.argv[2]||25);
assert.ok(Number.isInteger(runs)&&runs>0&&runs<=1000,'每组对局数应为 1 到 1000 的整数');
const originals=new Map(createDeck().map(c=>[c.id,c.image]));
const events={},types={};
const report={games:0,runsPerConfiguration:runs,steps:0,longest:0,events,types};
function check(s){
 const seen=new Set();
 for(const pile of [s.drawPile,s.discardPile,...s.players.map(p=>p.hand)]){
   for(const c of pile){
     assert.ok(!seen.has(c.id),'同一张牌重复出现');seen.add(c.id);
     assert.equal(originals.get(c.id),c.image,'牌号与图像不匹配');
   }
 }
 assert.equal(seen.size,108);
 if(s.phase!=='over')assert.ok(!s.players[s.turn].finished);
}
function play(options,level){
 let r=options.seed;
 const oldRandom=Math.random;
 Math.random=()=>((r=(Math.imul(r,1664525)+1013904223)>>>0)/4294967296);
 try{
   let s=createGame(options),n=0;
   check(s);
   while(s.phase!=='over'){
     assert.ok(n++<2000,'超出步数上限');
     const next=aiAction(s,level);
     assert.notEqual(next,s,'电脑未执行操作');
     const evt=tableChange(s,next);
     assert.ok(evt,'缺少前端事件');
     const label=evt.type==='play'?evt.kind:evt.type;
     events[label]=(events[label]||0)+1;
     s=next;check(s);
   }
   const ranks=rankingOf(s);
   assert.equal(ranks.length,options.playerCount);
   assert.equal(new Set(ranks).size,options.playerCount);
   assert.equal(ranks[0],s.winner);
   if(options.winCondition==='elimination')assert.equal(ranks.at(-1),s.loser);
   report.games++;report.steps+=n;report.longest=Math.max(n,report.longest);
   const type=[options.playerCount,options.winCondition,options.profile,level].join('/');
   types[type]=(types[type]||0)+1;
 }catch(e){console.error(options,level);throw e;}
 finally{Math.random=oldRandom;}
}
for(const playerCount of [2,3,4])for(const profile of ['legacy','duel'])
 for(const winCondition of ['first','elimination'])for(const level of ['easy','normal','hard'])
  for(let i=0;i<runs;i++)play({playerCount,profile,winCondition,seed:(0x71a9cd1+Math.imul(i+1,0x9e3779b1))>>>0},level);
console.log(JSON.stringify(report,null,2));
