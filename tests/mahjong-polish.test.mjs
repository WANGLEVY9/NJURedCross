/** Additional regression tests for the presentation and room updates. */
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Buffer } from 'node:buffer';
import { setTimeout as delay } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';
import { handleMahjongRequest } from '../lib/games/mahjong-room.js';
import {
  actorSeat, applyAction, canWin, claimChoices, createGame, project, tingTiles, TILES_NUMBER, TILES_ALL,
} from '../public/app/games/mahjong/engine.js';
import { tileLabel, tileFaceCell } from '../public/app/games/mahjong/data.js';

function play(state, action) {
  const result = applyAction(state, action);
  assert.equal(result.error, null);
  return result.state;
}
test('34 种牌面各自对应一个图集单元，未知短码不能误入图集', async () => {
  const sheet = await readFile(new URL('../public/assets/mahjong/faces.svg',import.meta.url),'utf8');
  assert.match(sheet, /viewBox="0 0 1000 536"/);
  const cells=new Set();
  for (const tile of new Set(TILES_ALL)) {
    const {col,row}=tileFaceCell(tile);
    assert.ok(col>=0 && col<9 && row>=0 && row<4);
    cells.add(row*10+col);
    assert.ok(tileLabel(tile));
  }
  assert.equal(cells.size,34);
  for (const bad of ['0m','10p','ss','',null]) assert.equal(tileFaceCell(bad),null);
});

test('上家是第 4 席时，本席能吃相邻顺子，缺牌时不显示吃', () => {
  const s=createGame({seed:25});
  for (const tile of ['6m','B','S','7s']) play(s,{type:'discard',seat:s.turn,tile});
  assert.equal(s.pending?.by,3);
  assert.equal(actorSeat(s),0);
  assert.deepEqual(claimChoices(project(s,0),0),['chi']);
  const copy=structuredClone(s);
  copy.players[0].hand=['1m','7p'];
  assert.deepEqual(claimChoices(copy,0),[]);
  play(s,{type:'claim',choice:'chi'});
  assert.deepEqual(s.players[0].melds[0].tiles,['5s','6s','7s']);
});

test('响应投影只列可见字段，客户端副本修改不改变服务端状态', () => {
  const s=createGame({seed:5});
  for (const tile of ['4m','Z','N']) play(s,{type:'discard',seat:s.turn,tile});
  assert.equal(actorSeat(s),0);
  assert.deepEqual(claimChoices(s,0),['peng']);
  const snap=structuredClone(s);
  for(let seat=0;seat<4;seat++){
    const v=project(s,seat);
    assert.deepEqual(Object.keys(v.pending).sort(),['actor','by','kind','stage','tile']);
    assert.equal(v.rngState,null);
    assert.deepEqual(v.wall,[]);
    assert.equal(v.wallCount,s.wall.length);
    assert.deepEqual(v.players.map(p=>p.hand.length),s.players.map((p,i)=>seat===i?p.hand.length:0));
    v.pending.by=99;
    v.players[seat].hand.pop();
    v.log[0].text='测试';
    v.lastDiscard.tile='-';
    assert.deepEqual(s,snap);
  }
});

test('胡牌阶段结束后不再显示和牌选项，暂存意向不进入投影', () => {
  const s=createGame({seed:9019});
  for(const tile of ['9m','Z','4s'])play(s,{type:'discard',seat:s.turn,tile});
  assert.ok(canWin(s,0,'4s'));
  assert.ok(claimChoices(s,0).includes('hu'));
  s.pending.stage='claim';
  s.pending.deferred={1:{choice:'gang'}};
  assert.ok(!claimChoices(s,0).includes('hu'));
  assert.equal(project(s,2).pending.deferred,undefined);
});

test('七对与多种副露的听牌候选只查不改，含重复牌时无重复结果', () => {
  for (const seed of [1,25,238,9019,18810,201952]) {
    const s=createGame({seed});
    if(seed===238)play(s,{type:'gang',seat:0,tile:'6s'});
    const copy=structuredClone(s);
    const hints=tingTiles(s,0);
    assert.equal(new Set(hints).size,hints.length);
    assert.deepEqual(s,copy);
    const expected=[];
    for (const d of new Set(s.players[0].hand)){
      const next=structuredClone(s);
      next.players[0].hand.splice(next.players[0].hand.indexOf(d),1);
      if([...new Set(TILES_ALL)].some(t=>canWin(next,0,t)))expected.push(d);
    }
    assert.deepEqual(hints,expected);
  }
});

test('一副完整 108 张数牌，依次三家自摸退桌，整局分数守恒且先和者不再支付', () => {
  const s=createGame({mode:'xuecan',seed:321});
  const rack=TILES_NUMBER.slice();
  function take(t) {
    const i=rack.indexOf(t);
    assert.ok(i>=0,'未越过四张上限');
    return rack.splice(i,1)[0];
  }
  const draws=[];
  for (const [i,suit] of ['m','p','s'].entries()) {
    const other=['p','s','m'][i];
    s.players[i].hand=[
      ...Array.from({length:9},(_,k)=>take((k+1)+suit)),
      ...[1,2,3,5].map(n=>take(n+other)),
    ];
    draws.push(take('5'+other));
  }
  s.players[3].hand=rack.splice(0,13);
  s.wall=[...draws,...rack];
  const deck=[...s.wall,...s.players.flatMap(p=>p.hand)].sort();
  assert.deepEqual(deck,TILES_NUMBER.slice().sort());
  for(const suit of ['s','m','p','s'])play(s,{type:'missing',suit});
  const retired=[];
  for(let seat=0;seat<3;seat++){
    assert.equal(actorSeat(s),seat);
    assert.ok(canWin(s,seat));
    const balance=s.players[seat].score;
    play(s,{type:'hu',seat});
    retired.forEach((score,n)=>assert.equal(s.players[n].score,score));
    retired.push(s.players[seat].score);
    assert.equal(s.players[seat].score-balance,s.result.fan*(3-seat));
    assert.equal(s.players.reduce((sum,p)=>sum+p.score,0),0);
    assert.equal(s.phase,seat===2?'over':'playing');
  }
  assert.equal(s.players.filter(p=>p.won).length,3);
  assert.deepEqual(s.players.map(p=>p.score),[6,2,-2,-6]);
  assert.deepEqual([...s.wall,...s.players.flatMap(p=>p.hand)].sort(),deck);
});

let server, prefix;
before(async ()=>{
  server=http.createServer((req,res)=>{
    void handleMahjongRequest(req,res,new URL(req.url,'http://localhost')).then(handled=>{
      if(!handled){res.writeHead(404);res.end();}
    });
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  prefix='http://127.0.0.1:'+server.address().port+'/api/games/mahjong/rooms';
});
after(async ()=>{
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
});
async function post(url,data) {
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  return {status:response.status,...await response.json()};
}
function url(session,what='state'){
  return prefix+'/'+session.roomId+'/'+what;
}
async function view(session,args=''){
  const response=await fetch(url(session)+'?seat='+session.seat+'&token='+session.token+args);
  return await response.json();
}
async function group(mode='tuodao'){
  const host=await post(prefix,{name:'金陵',mode});
  const all=[host];
  for(let i=1;i<4;i++)all.push(await post(url(host,'join'),{name:'同学'+i}));
  return all;
}
function submit(s,type,extra={}){
  return post(url(s,'action'),{seat:s.seat,token:s.token,type,...extra});
}

test('中文昵称即使在 UTF-8 字符中间分片也可正确解码',async()=>{
  const payload=Buffer.from(JSON.stringify({name:'鹤影🀄映月'}));
  const cut=payload.indexOf(Buffer.from('鹤'))+1;
  const created=await new Promise((resolve,reject)=>{
    const req=http.request(prefix,{method:'POST',headers:{'Content-Type':'application/json'}},response=>{
      response.setEncoding('utf8');
      let body='';
      response.on('data',data=>{body+=data;});
      response.on('end',()=>resolve(JSON.parse(body)));
    });
    req.on('error',reject);
    req.write(payload.subarray(0,cut));
    void delay(16).then(()=>req.end(payload.subarray(cut)));
  });
  assert.equal((await view(created)).seats[0].name,'鹤影🀄映月');
});

test('同一版本并发提交两次只接受一次，旧动作不污染下一次摸打',async()=>{
  const [host]=await group();
  assert.equal((await submit(host,'start',{expectedRevision:0})).revision,1);
  const before=await view(host);
  const cmd={tile:before.state.players[0].hand[0],expectedRevision:1};
  const replies=await Promise.all([submit(host,'discard',cmd),submit(host,'discard',cmd)]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
  const afterMove=await view(host);
  assert.equal(afterMove.revision,2);
  assert.equal(afterMove.state.players[0].hand.length,13);
  assert.equal((await submit(host,'discard',cmd)).status,409);
  assert.deepEqual((await view(host)).state,afterMove.state);
});

test('聊天与在线心跳不作出牌计数，轮询未变化时只返回版本',async()=>{
  const [host,guest]=await group('xuecan');
  await submit(host,'start',{expectedRevision:0});
  const base=await view(host);
  assert.equal((await submit(guest,'chat',{text:'春江月夜'})).ok,true);
  await delay(125);
  const updated=await view(host);
  assert.equal(updated.messages.at(-1).text,'春江月夜');
  assert.ok(updated.version>base.version);
  assert.equal(updated.revision,base.revision);
  assert.deepEqual(await view(host,'&live=1&version='+updated.version),{ok:true,version:updated.version,unchanged:true});
  assert.equal((await submit(host,'missing',{suit:'p',expectedRevision:base.revision})).status,200);
  const visible=await view(guest);
  assert.equal(visible.state.players[0].missing,'已定缺');
  assert.equal(visible.state.log.length<=4,true);
});

test('轮询玩家离席再回桌可恢复在线状态，消息读取不自动入座',async()=>{
  const [host,guest]=await group();
  await submit(host,'start');
  const before=await view(guest);
  const result=await post(url(guest,'leave'),{seat:guest.seat,token:guest.token});
  assert.ok(result.keepSeat);
  assert.equal((await view(guest)).seats[guest.seat].connected,false);
  const afterReentry=await view(guest,'&live=1');
  assert.ok(afterReentry.seats[guest.seat].connected);
  assert.deepEqual(before.state,afterReentry.state);
  assert.equal(before.revision,afterReentry.revision);
});

test('房间选择仅接受定义过的模式，对非对象请求返回格式错误',async()=>{
  for(const value of ['x',null,77,[]])assert.equal((await post(prefix,value)).status,400);
  const host=await post(prefix,{mode:'unknown',name:'同学'});
  assert.equal(host.mode,'tuodao');
  assert.equal((await view(host)).mode,'tuodao');
});
