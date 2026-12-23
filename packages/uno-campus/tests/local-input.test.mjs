import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dragIntent,inPile } from '../public/app/games/uno/pickup.js';
import { flightArea } from '../public/app/games/uno/scene.js';
import { transferPose } from '../public/app/games/uno/dealing.js';

test('分开轻点、水平滑动、向上拖出和向下撤回',()=>{
 assert.equal(dragIntent(6,5),'');
 assert.equal(dragIntent(10,0),'');
 assert.equal(dragIntent(12,-6),'rest');
 assert.equal(dragIntent(-12,-6,false),'lift');
 assert.equal(dragIntent(-11,-18),'lift');
 assert.equal(dragIntent(0,50),'rest');
 assert.equal(dragIntent(55,-59),'rest');
});
test('落点覆盖可见牌堆，经过相邻摸牌堆时不触发',()=>{
 for(const width of [42,61,87,95,133,200]){
   const p={x:253,y:154,w:width,h:1.525*width};
   assert.ok(inPile(p.x,p.y,p));
   assert.ok(inPile(p.x+.505*width,p.y-.762*width,p));
   assert.ok(!inPile(p.x-1.34*width,p.y,p));
   assert.ok(!inPile(p.x,p.y+1.26*width,p));
 }
});
test('牌堆、起点、收牌点以及飞牌中点在同一个画布区域内',()=>{
 for(const [width,height,w] of [[320,568,50],[667,320,54],[1440,900,138],[2160,1440,200]]){
   const region={left:0,top:0,width,height};
   const deck={x:width*.36,y:height*.4,w:w*.91,z:w*.24,spin:.036};
   const top={x:width*.51,y:height*.4,w};
   for(let slot=0;slot<11;slot++){
     const end={x:30+(width-60)*slot/10,y:height*.87,w:w*.77,spin:.06};
     const track={face:'r1.webp',end,slot};
     const area=flightArea(region,deck,top,null,[track]);
     const includes=p=>p.x>=area.left&&p.y>=area.top&&p.x<=area.left+area.width&&p.y<=area.top+area.height;
     assert.ok([top,deck,end].every(includes));
     for(let k=0;k<=20;k++){
        const pt=transferPose(deck,track,k/20);
        assert.ok(includes(pt)&&pt.z>=0&&pt.w>0);
     }
     const arrival=transferPose(deck,track,1);
     assert.ok(Math.abs(arrival.x-end.x)<.0001&&Math.abs(arrival.y-end.y)<.0001);
     assert.equal(arrival.w,end.w);
   }
 }
});
