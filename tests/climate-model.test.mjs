import fs from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { point, perimeter } from '../public/app/games/climate/preview/geometry.js';
import { ROLES } from '../public/app/games/climate/data.js';

const assets=new URL('../public/assets/climate/',import.meta.url);
const glb=fs.readFileSync(new URL('preview/observatory.glb',assets));
const bin=20+glb.readUInt32LE(12);
const data=JSON.parse(glb.subarray(20,bin));
const lookup=name=>data.nodes.find(n=>n.name===name);
const mesh=name=>data.meshes[lookup(name).mesh];
const children=name=>lookup(name).children.map(i=>data.nodes[i].name);
const ranges=name=>mesh(name).primitives.map(p=>data.accessors[p.attributes.POSITION]);
const minY=name=>Math.min(...ranges(name).map(a=>a.min[1]));
const maxY=name=>Math.max(...ranges(name).map(a=>a.max[1]));

test('审核桌为内嵌材质与索引的独立 GLB，场景不引用玩家资料',()=>{
  assert.equal(glb.toString('ascii',0,4),'glTF');
  assert.equal(glb.readUInt32LE(4),2);
  assert.equal(glb.readUInt32LE(8),glb.length);
  assert.equal(glb.toString('ascii',16,20),'JSON');
  assert.equal(glb.toString('ascii',bin+4,bin+7),'BIN');
  assert.equal(glb.readUInt32LE(bin),glb.length-bin-8);
  assert.ok(data.buffers.every(b=>!b.uri));
  assert.ok(data.images.every(img=>Number.isInteger(img.bufferView)&&!img.uri));
  assert.deepEqual(data.images.map(i=>i.name).sort(),['Walnut_Burl','Woven_Teal','thunderstorm']);
  const description=JSON.stringify(data);
  for(const role of Object.values(ROLES))assert.ok(!description.includes(role.name));
  assert.ok(!/displayRole|PRIVATE-CANARY|sessionStorage|roles\/|portraits\//.test(description));
  let triangles=0;
  for(const primitive of data.meshes.flatMap(m=>m.primitives)){
    assert.ok(Number.isInteger(primitive.attributes.NORMAL));
    const count=data.accessors[primitive.indices].count;
    assert.equal(count%3,0);
    triangles+=count/3;
  }
  assert.ok(triangles>30000);
});

test('天文台模型有实体桌沿、桌脚、穹顶及独立倾斜表盘，8 枚棋子复用同一网格',()=>{
  const foot=children('Station').filter(n=>n.startsWith('Foot'));
  assert.equal(foot.length,6);
  assert.ok(minY(foot[0])<minY('Rim')&&minY('Rim')<-.1&&maxY('Rim')>.015);
  const pieces=data.nodes.filter(o=>/^Seat\d+$/.test(o.name));
  assert.equal(pieces.length,8);
  assert.equal(new Set(pieces.map(p=>p.mesh)).size,1);
  assert.equal(new Set(pieces.map(p=>p.translation.join(','))).size,8);
  assert.ok(maxY('Seat01')-minY('Seat01')>.09);
  assert.ok(children('Tilt').includes('Needle')&&children('Tilt').includes('Barometer'));
  assert.ok(lookup('Tilt').rotation[0]>.2&&lookup('Rack').rotation[0]>.1);
  assert.ok(data.materials.find(m=>m.name==='Polished brass').pbrMetallicRoughness.metallicFactor>.8);
});

test('原始雷电卡逐字节入模，牌背装饰高于叠牌并低于牌面',()=>{
  const image=data.images.find(i=>i.name==='thunderstorm');
  const view=data.bufferViews[image.bufferView];
  const offset=bin+8+view.byteOffset;
  assert.deepEqual(glb.subarray(offset,offset+view.byteLength),fs.readFileSync(new URL('thunderstorm.png',assets)));
  const border=maxY('Back');
  assert.ok(border<minY('Front'));
  // Rack clips stand above the face only at its foot. Check the central card stack separately.
  const p=mesh('DeckEdges').primitives.find(p=>data.materials[p.material].name==='Blued steel');
  const top=data.accessors[p.attributes.POSITION].max[1];
  assert.ok(minY('Back')>top);
});

test('5 至 13 席环形顺序从远端开始，横竖屏座号唯一',()=>{
  for(const [a,b] of [[.75,.45],[.45,.75],[1,.25],[.25,1]]){
    for(let count=5;count<=13;count++){
      const list=perimeter(a,b,count);
      assert.deepEqual([list[0].x,list[0].y],point(a,b,0));
      assert.equal(list.length,count);
      for(let i=0;i<count;i++){
        const p=list[i],q=list[(i+1)%count];
        assert.ok(Math.abs(Math.abs(p.x/a)**2.55+Math.abs(p.y/b)**2.55-1)<1e-6);
        assert.ok(p.x*q.y-p.y*q.x>0);
      }
    }
  }
});
