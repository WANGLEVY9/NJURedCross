import test from 'node:test';
import assert from 'node:assert/strict';
import { createRiver, recordRiver } from '../public/app/games/mahjong/river.js';
import { deskLog } from '../public/app/games/mahjong/scenery.js';

function discard(log,by,tile) {
  const state={lastDiscard:{by,tile,at:4}};
  const prev=structuredClone(state);
  recordRiver(log,{type:'discard'},state);
  assert.deepEqual(state,prev);
}

test('桌心大牌与四家牌河分开，当前牌在下一次有效出牌后入河',()=>{
  const r=createRiver();
  discard(r,1,'4m');
  assert.deepEqual(r.rows,[[],[],[],[]]);
  recordRiver(r,{type:'claim',choice:'pass'},{lastDiscard:{tile:'4m',by:1}});
  assert.deepEqual(r.rows,[[],[],[],[]]);
  discard(r,2,'4m');
  discard(r,0,'E');
  assert.deepEqual(r.rows,[[],['4m'],['4m'],[]]);
  assert.deepEqual(r.center,{by:0,tile:'E'});
});

test('同一张牌连续出现不去重，每个绝对座位最多保留六张',()=>{
  const r=createRiver();
  for (const s of ['2p','1s','Z','Z','W','5p','5p','9m']) discard(r,3,s);
  assert.deepEqual(r.rows,[[],[],[],['1s','Z','Z','W','5p','5p']]);
  assert.deepEqual(r.center,{by:3,tile:'9m'});
});

test('已吃、碰、明杠、点和的牌不再作为无主弃牌显示',()=>{
  for (const choice of ['chi','peng','gang','hu']) {
    const r=createRiver();
    discard(r,2,'3m');
    recordRiver(r,{type:'claim',choice},{lastDiscard:choice==='hu'?{by:2,tile:'3m'}:null});
    discard(r,3,'S');
    assert.deepEqual(r.rows,[[],[],[],[]],choice);
  }
});

test('暗杠或补杠后仍记录之前无人收走的公开弃牌',()=>{
  const r=createRiver();
  discard(r,1,'3s');
  recordRiver(r,{type:'gang'},{lastDiscard:null});
  assert.deepEqual(r.rows,[[],['3s'],[],[]]);
  discard(r,2,'B');
  assert.deepEqual(r.rows,[[],['3s'],[],[]]);
});

test('暂存响应意向不能提前收牌。延迟响应被兑现时才清空桌心',()=>{
  const r=createRiver();
  discard(r,2,'N');
  recordRiver(r,{type:'claim',choice:'peng'},{lastDiscard:{by:2,tile:'N'}});
  assert.deepEqual(r.center,{by:2,tile:'N'});
  recordRiver(r,{type:'claim',choice:'pass'},{lastDiscard:null});
  assert.equal(r.center,null);
  discard(r,3,'E');
  assert.deepEqual(r.rows,[[],[],[],[]]);
});

test('开局和重开房间分别使用空历史，摸牌与定缺不写入牌河',()=>{
  const a=createRiver(),b=createRiver();
  discard(a,2,'F');discard(a,0,'B');
  for (const type of ['draw','missing','hu']) recordRiver(b,{type},{lastDiscard:null});
  assert.deepEqual(b,createRiver());
  assert.deepEqual(a.rows[2],['F']);
});

test('出牌记录翻译引擎牌码，保留昵称中的字母、数字与标点',()=>{
  assert.equal(deskLog('E打出 B。'),'E打出 白。');
  assert.equal(deskLog('小红1s碰 9m。'),'小红1s碰 九万。');
  assert.equal(deskLog('7p打出 5p。'),'7p打出 五筒。');
  assert.equal(deskLog('玩家吃 3s。'),'玩家吃 三条。');
  assert.equal(deskLog('N摸牌。'),'N摸牌。');
});
