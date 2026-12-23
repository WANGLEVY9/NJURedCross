import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createDeck,createGame,nextRound,legalMoves,topCard,canChallenge,rankingOf } from '../public/app/games/uno/engine.js';
import { makeOpening,applyOpening,dieAxes,rollDie,dieAt,upperFace } from '../public/app/games/uno/dice.js';
import { dieMesh } from '../public/app/games/uno/dice-model.js';
import { tokenMesh } from '../public/app/games/uno/tokens.js';
import { startSolo } from '../public/app/games/uno/practice.js';
import { command,aiAction,caption,projectLocal,tableChange,challengeCost } from '../public/app/games/uno/gameplay.js';
import { chooseAiMove } from '../public/app/games/uno/ai.js';
const cards=s=>s.players.flatMap(p=>p.hand).concat(s.discardPile,s.drawPile);
function valid(s){
 const c=cards(s);
 assert.equal(c.length,108);
 assert.equal(new Set(c.map(v=>v.id)).size,108);
 assert.ok(!s.players[s.turn].finished||s.phase==='over');
}
const play=(s,cardId,chosenColor)=>command(s,'play',{cardId,chosenColor});
const seedSeries=(...seq)=>()=>{assert.ok(seq.length,'缺少掷骰种子');return seq.shift();};
const approx=(a,b,err=1e-8)=>assert.ok(Math.abs(a-b)<=err,String(a)+' != '+String(b));

test('校验 54 种原始牌面、牌背和头像的 SHA-256',()=>{
 const originals=readFileSync(new URL('../docs/original-art.sha256',import.meta.url),'utf8').trim().split(/\r?\n/);
 const files=new Set();
 for(const record of originals){
   const [digest,file]=record.split('  ');
   assert.match(file,/^public\/assets\/uno\/[\w-]+\.webp$/);
   const bytes=readFileSync(new URL('../../../'+file,import.meta.url));
   assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,file);
   files.add(file.split('/').pop());
 }
 assert.equal(files.size,59);assert.ok(files.has('back.webp'));
 const faces=new Set(createDeck().map(c=>c.image));
 assert.equal(faces.size,54);
 for(const name of faces)assert.ok(files.has(name));
});
test('圆角骰子网格六面按法线计点，厚度与碰撞半径相符',()=>{
 const {vertices:v,indices:f}=dieMesh();
 const points=new Set(),n=v.length/9;
 assert.ok(f.length%3===0&&f.every(i=>Number.isInteger(i)&&i>=0&&i<n));
 for(let j=0;j<v.length;j+=9){
   approx(Math.hypot(...v.slice(j+3,j+6)),1);
   const p=v.slice(j,j+3);
   assert.ok(p.every(x=>Math.abs(x)<=.5));
   approx(Math.hypot(...p.map(x=>Math.max(0,Math.abs(x)-.373))),.127);
   if(Math.max(...p.map(Math.abs))===.5)points.add(v[j+8]);
 }
 assert.deepEqual([...points],[1,2,3,4,5,6]);
});
test('六个正交面对应渲染器的点数，斜边不能作最终结果',()=>{
 const r=Math.SQRT1_2;
 [[0,0,0,1],[r,0,0,r],[0,-r,0,r],[0,r,0,r],[-r,0,0,r],[1,0,0,0]].forEach((q,i)=>{
   const f=upperFace(q);assert.equal(f.value,i+1);approx(f.level,1);
 });
 assert.ok(upperFace([Math.sin(Math.PI/8),0,0,Math.cos(Math.PI/8)]).level<.8);
});
test('同一颗骰子的演出与服务器点数一致，轨迹在绒布和四面挡板内',()=>{
 const results=new Set();
 for(let i=1;i<=95;i++){
   const r=rollDie(i),server=rollDie(i,false);
   assert.equal(r.value,server.value);assert.equal(r.time,server.time);
   assert.equal(server.frames.length,0);
   assert.ok(r.marks.length>0&&r.marks.every(k=>k.ms<=r.time));
   if(r.settled){
     results.add(r.value);
     assert.equal(upperFace(dieAt(r,r.time).q).value,r.value);
     assert.ok(upperFace(r.rest).level>.9998);
   }else assert.equal(r.value,0);
   for(const p of r.frames){
     approx(Math.hypot(...p.q),1);
     const m=dieAxes(p.q),wall=[1.14-Math.abs(p.x),1.22-Math.abs(p.y),p.z];
     for(let j=0;j<3;j++){
       const reach=.127+.373*(Math.abs(m[j])+Math.abs(m[j+3])+Math.abs(m[j+6]));
       assert.ok(wall[j]+1e-8>=reach);
     }
   }
   approx(Math.hypot(...dieAt(r,r.time*.363).q),1);
 }
 assert.equal(results.size,6);
});
test('掷骰决定先手，最高同点只让并列者加掷',()=>{
 const draw=makeOpening(4,seedSeries(0,1,2,3,4,8));
 assert.equal(draw.winner,2);
 assert.deepEqual(draw.runs[0].leaders,[1,2]);
 assert.deepEqual(draw.runs[1].throws.map(t=>t.seat),[1,2]);
 assert.equal(draw.runs[1].at,draw.runs[0].duration);
 assert.equal(draw.duration,draw.runs.reduce((n,r)=>n+r.duration,0));
});
test('连续平局有上限，拒绝无效人数',()=>{
 for(const n of [0,1,5,3.3])assert.throws(()=>makeOpening(n,()=>0),RangeError);
 assert.throws(()=>makeOpening(2,()=>0),/同点/);
});
test('掷骰只改变先手与记录，不影响洗牌和随机数状态',()=>{
 const s=createGame({seed:46728,playerCount:3}),draw=makeOpening(3,seedSeries(7,8,5));
 const t=applyOpening(s,draw);
 assert.equal(t.turn,1);assert.equal(s.turn,0);
 assert.deepEqual(cards(s),cards(t));
 assert.equal(s.rngState,t.rngState);
 assert.match(t.log.at(-1),/小南先出牌/);
 assert.ok(!('rngState' in draw));
});
test('功能牌立体网格均有正面、背面及倒角，顶点均为有限数',()=>{
 for(const name of ['two','four','reverse','skip','slice']){
   const mesh=tokenMesh(name);
   assert.ok(mesh.length>54&&mesh.length%18===0&&mesh.every(Number.isFinite));
   const side=new Set();
   for(let i=0;i<mesh.length;i+=6){
     approx(Math.hypot(...mesh.slice(i+3,i+6)),1,.001);
     side.add(mesh[i+5]);
   }
   assert.ok(side.has(0)&&side.has(-1)&&side.has(1));
 }
});


test('七个练习都来自完整牌组，刷新状态后仍有 108 个不同牌号',()=>{
 for(const preset of ['special','choice','red','blue','finish','many','transfer']){
   const {state,seq}=startSolo(preset);
   assert.equal(state.turn,0);valid(state);
   assert.equal(seq,['red','blue','transfer'].includes(preset)?4:0);
   assert.deepEqual(state,startSolo(preset).state);
 }
 assert.equal(startSolo('many').state.players[0].hand.length,20);
});
test('练习一手就能选反转、加二或加四，均有对应动作',()=>{
 const {state:s}=startSolo('special');
 assert.deepEqual(legalMoves(s),['c21','c23','c106']);
 for(const [id,tag,amount,seat] of [['c21','draw2',2,1],['c23','reverse',0,3],['c106','wild4',4,1]]){
   const t=play(s,id,id==='c106'?'b':null);
   valid(t);
   const ev=tableChange(s,t);
   assert.equal(ev.kind,tag);assert.equal(ev.amount,amount);assert.equal(ev.next,seat);
   assert.ok(caption(ev,projectLocal(t)).length>0);
   assert.equal(ev.direction,tag==='reverse'?-1:1);
 }
});
test('禁止跳过有效下家，普通变色不造成待抽',()=>{
 const {state:s}=startSolo('choice');
 const skip=tableChange(s,play(s,'c100'));
 assert.equal(skip.kind,'skip');assert.equal(skip.skip,1);assert.equal(skip.next,2);
 const wild=tableChange(s,play(s,'c103','g'));
 assert.equal(wild.kind,'wild');assert.equal(wild.color,'g');assert.equal(wild.amount,0);
});
test('选色前不飞牌，确认后只飞一次',()=>{
 const s=startSolo('special').state;
 const t=play(s,'c106');
 assert.equal(t.phase,'choosing');assert.equal(tableChange(s,t),null);
 assert.deepEqual(t.players[0].hand,s.players[0].hand);
 const u=command(t,'color',{color:'y'});
 assert.equal(tableChange(t,u).card.id,'c106');assert.equal(u.pendingDraw,4);
 assert.equal(tableChange(u,u),null);
 assert.equal(tableChange(u,command(u,'color',{color:'y'})),null);
});
test('两个质疑场景的原色、当前色相同，判定与罚抽对象不同',()=>{
 for(const name of ['red','blue']){
   const {state:s}=startSolo(name);const t=command(s,'challenge');
   const ev=tableChange(s,t);
   assert.ok(canChallenge(s,0));assert.equal(ev.type,'challenge');
   assert.equal(ev.before,'r');assert.equal(s.currentColor,'b');assert.equal(t.currentColor,'b');
   assert.equal(ev.ok,name==='red');
   assert.equal(ev.drawn,ev.ok?4:6);assert.equal(ev.target,ev.ok?3:0);
   assert.equal(t.turn,ev.ok?0:1);
   assert.equal(t.pendingDraw,0);assert.equal(t.pendingChallenge,null);
   valid(t);
 }
});
test('加四叠至八张后质疑成功，出牌者抽八张且撤销喊牌状态',()=>{
 const s=startSolo('red').state;
 const t=play(s,'c108','g');
 assert.equal(t.pendingDraw,8);assert.ok(t.pendingChallenge.hadColorBefore);
 t.players[0].saidUno=true;
 const u=command(t,'challenge');
 assert.equal(tableChange(t,u).drawn,8);
 assert.equal(u.turn,1);assert.equal(u.players[0].saidUno,false);
 valid(u);
});
test('约定的两种质疑失败罚量互不串用',()=>{
 for(const profile of ['legacy','duel']){
   const s=play(startSolo('red').state,'c108','g');
   // 用指定判定快照验证失败分支，牌库和手牌保持来源局面。
   s.profile=profile;s.pendingChallenge.hadColorBefore=false;s.players[1].saidUno=true;
   const u=command(s,'challenge');
   assert.equal(challengeCost(s),profile==='duel'?10:6);
   assert.equal(tableChange(s,u).drawn,challengeCost(s));
   assert.equal(u.players[1].saidUno,false);
   assert.equal(u.turn,2);valid(u);
 }
});
test('试验房规的困难电脑能主动质疑，决策不读取权威判定',()=>{
 const s=startSolo('blue').state;
 s.profile='duel';
 Object.defineProperty(s.pendingChallenge,'hadColorBefore',{get(){throw Error('偷看判定');}});
 for(const p of s.players.slice(1))p.hand=new Proxy(p.hand,{get(a,k){
   if(k==='length')return a.length;throw Error('偷看对家手牌');
 }});
 assert.equal(chooseAiMove(s,0,'hard').type,'challenge');
 s.profile='legacy';assert.notEqual(chooseAiMove(s,0,'hard').type,'challenge');
});
test('界面投影不包括洗牌种子、其他手牌、牌库和未公开的质疑判定',()=>{
 const {state,seq,event}=startSolo('red');
 const v=projectLocal(state,seq,event);
 for(const key of ['rngState','pendingChallenge','players','drawPile','discardPile'])assert.ok(!(key in v));
 assert.ok(v.seats.every(p=>!('hand'in p)));
 assert.deepEqual(v.selfHand,state.players[0].hand);
 assert.ok(!JSON.stringify(v).includes('hadColorBefore'));
 assert.equal(v.challengeBaseColor,'r');
});
test('忘喊后本座立即补两张，提前喊牌的双人反转则有再次出牌机会',()=>{
 const s=startSolo('finish').state;
 const penalty=play(s,'c47');
 assert.equal(tableChange(s,penalty).drawn,2);assert.equal(penalty.players[0].hand.length,3);
 const shouted=command(s,'uno');
 assert.equal(tableChange(s,shouted).type,'uno');
 const one=play(shouted,'c47');
 assert.ok(tableChange(shouted,one).again);assert.equal(one.turn,0);
 const win=play(one,'c31');
 assert.equal(win.phase,'over');assert.equal(win.winner,0);
 assert.ok(tableChange(one,win).ended);
 assert.equal(rankingOf(win)[0],0);
 valid(win);
});
test('新一局写入真实局号，累计分、人数、房规保留',()=>{
 const s=createGame({seed:457,winCondition:'elimination',profile:'duel',playerCount:3});
 s.scores=[31,44,0];s.round=7;
 const result=nextRound(s,194);
 assert.match(result.log[0],/第 8 局/);
 assert.equal(result.players.length,3);
 assert.equal(result.profile,'duel');
 assert.equal(result.winCondition,'elimination');assert.deepEqual(result.scores,s.scores);
 assert.equal(tableChange(s,result),null);valid(result);
});
test('2 至 4 人，两种胜负方式与两种房规均能完成对局，逐步检查牌号守恒和事件',()=>{
 for(const count of [2,3,4])for(const profile of ['legacy','duel'])for(const winCondition of ['first','elimination']){
   let s=createGame({seed:9152+count,playerCount:count,profile,winCondition});
   for(let i=0;i<600&&s.phase==='playing';i++){
     const t=aiAction(s,'hard');
     assert.ok(tableChange(s,t),'未产生有效动作 '+i);
     valid(t);s=t;
   }
   assert.equal(s.phase,'over');assert.equal(s.players[s.winner].hand.length,0);
   assert.equal(new Set(rankingOf(s)).size,count);
   assert.equal(s.finishedOrder.length,winCondition==='elimination'?count-1:1);
 }
});


test('红格格把红色改成蓝色，只剩普通变色可接时不应先飞四张罚牌',()=>{
 const {state:s,event}=startSolo('transfer');
 const v=projectLocal(s,4,event);
 assert.equal(v.challengeBaseColor,'r');assert.equal(v.currentColor,'b');
 assert.equal(v.pendingDraw,4);assert.equal(event.drawn,0);
 assert.deepEqual(v.legal,['c102']);
 const t=play(s,'c102','y');
 assert.equal(tableChange(s,t).drawn,0);assert.equal(t.pendingDraw,4);
 assert.equal(t.currentColor,'y');assert.equal(t.pendingChallenge,null);
 assert.equal(t.turn,1);assert.equal(t.players[1].hand.length,s.players[1].hand.length);
 const u=command(t,'draw');
 const receive=tableChange(t,u);
 assert.equal(receive.drawn,4);assert.equal(receive.who,1);assert.equal(receive.next,2);
 valid(u);
});
