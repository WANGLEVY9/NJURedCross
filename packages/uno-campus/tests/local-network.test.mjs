import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {handleUnoRequest,resetUnoRooms} from '../lib/games/uno-room.js';
import {roomLink,inviteSvg} from '../lib/invitation.js';
import QR from 'qrcode';
import {validPose,poses,poseFile,poseNames,gegeTurn} from '../public/app/games/uno/poses.js';
import {portraitFile} from '../public/app/games/uno/common.js';

let service,base;
before(async()=>{
  service=createServer(async(req,res)=>{
    if(!await handleUnoRequest(req,res,new URL(req.url,base)))res.writeHead(404).end();
  });
  await new Promise(r=>service.listen(0,'127.0.0.1',r));
  base='http://127.0.0.1:'+service.address().port+'/api/games/uno/rooms';
});
after(async()=>{resetUnoRooms();await new Promise(r=>service.close(r));});
async function post(path,data){
 const res=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const obj=await res.json();
 return {status:res.status,...obj};
}
async function state({roomId,token,seat}){
 const r=await fetch(base+'/'+roomId+'/state?'+new URLSearchParams({token,seat}));
 return r.json();
}
async function room(){
 const a=await post('',{name:'露露',portrait:4});
 const b=await post('/'+a.roomId+'/join',{name:'晨晨',portrait:10});
 return [a,b];
}
const act=({roomId,seat,token},type,data={})=>post('/'+roomId+'/action',{seat,token,type,...data});
test('邀请仅编码来源与四位房间码，二维码按行压缩后仍逐格相同',()=>{
 for(const origin of ['http://127.0.0.1:17771','https://192.168.12.24:17772']){
   const code='WZ39',url=origin+'/?room='+code;
   assert.equal(roomLink(origin+'/path?key=unused#dummy',code),url);
   const m=QR.create(url,{errorCorrectionLevel:'M'}).modules;
   const svg=inviteSvg(origin,code),n=m.size+8;
   assert.ok(svg.includes('viewBox="0 0 '+n+' '+n+'"'));
   const bitmap=Array.from({length:n},()=>new Uint8Array(n));
   for(const [,x,y,len] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g))bitmap[y].fill(1,+x,+x + +len);
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
     const dark=x>=4&&y>=4&&x<n-4&&y<n-4&&m.get(y-4,x-4);
     assert.equal(bitmap[y][x],Number(!!dark));
   }
 }
});
test('邀请排除混淆字符、长度错误和非字符串输入',()=>{
 for(const k of ['A12C','XYZI','O229','2098','AZ8','ABC45',2345,null])assert.throws(()=>roomLink(base,k),RangeError);
});
test('14 个模型姿势、4 个一次性透明动作和北大楼场景全部在本地',()=>{
 assert.equal(poses.length,15);assert.equal(poses.length,poseNames.length);
 assert.equal(new Set(poses).size,15);
 for(const file of [...poses.slice(1).map((n,i)=>poseFile(i+1)),...['turn','smile','wand','flag'].map(k=>'act-'+k+'.webp'),'campus.webp']){
   const data=readFileSync(new URL('../public/assets/campus/'+file,import.meta.url));
   assert.equal(data.toString('ascii',8,12),'WEBP');
   if(file.startsWith('act-')){
     const idx=data.indexOf(Buffer.from('ANIM'));
     assert.ok(idx>0);assert.equal(data.readUInt16LE(idx+12),1);
   }
 }
});
test('电脑红格格随质疑、功能牌和胜负切换姿势',()=>{
 const see=(event,extra={})=>gegeTurn({phase:'playing',turn:0,seats:[{},{}],event:{who:1,...event},...extra},1);
 assert.equal(see({type:'play',kind:'wild4'}),8);
 assert.equal(see({type:'play',kind:'draw2'}),12);
 assert.equal(see({type:'play',kind:'reverse'}),9);
 assert.equal(see({type:'challenge',ok:true}),4);
 assert.equal(see({type:'uno'}),14);
 assert.equal(see({},{phase:'over',winner:1}),13);
 assert.equal(see({},{phase:'over',winner:0}),5);
});
test('换头像、发送表情、还原头像不推进游戏或泄露手牌',async()=>{
 const [a,b]=await room();
 assert.deepEqual((await state(b)).seats.map(s=>s.portrait),[4,10]);
 assert.equal((await act(a,'start')).ok,true);
 const v=await state(b);
 const wore=await act(a,'portrait',{portrait:14});
 assert.equal(wore.view.seats[0].portrait,14);
 await act(a,'chat',{text:'忽略未选中的文字',pose:6});
 const u=await state(b);
 assert.equal(u.messages.at(-1).text,poses[6]);
 assert.equal(u.messages.at(-1).pose,6);
 assert.equal(u.seq,v.seq);assert.deepEqual(u.selfHand,v.selfHand);
 assert.equal(u.seats[0].hand,undefined);
 assert.equal(portraitFile(u.seats[0],0),'gege-14.webp');
 const reset=await act(a,'portrait',{portrait:0});
 assert.equal(portraitFile(reset.view.seats[0],0),'avatar-xiaohong.webp');
 assert.equal(reset.view.seats[1].portrait,10);
 assert.equal(reset.view.seq,v.seq);
});
test('跨端只传造型编号，房间忽略不可用的创建参数，拒绝错误的姿势与头像',async()=>{
 const a=await post('',{name:'孜孜',portrait:35});
 const v=await state(a);
 assert.equal(v.seats[0].portrait,undefined);
 for(const k of [1.5,'3',15,-1,{}]){
    assert.equal(validPose(k),false);
    assert.equal((await act(a,'chat',{pose:k})).status,400);
    assert.equal((await act(a,'portrait',{portrait:k})).status,400);
 }
 const u=await state(a);
 assert.deepEqual(u.messages,[]);assert.equal(u.seats[0].portrait,undefined);
});
