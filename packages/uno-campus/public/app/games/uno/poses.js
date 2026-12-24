// This module is also imported by the room server. Chat only transports a
// small pose number and its label. It never accepts an external image URL.
export const poses=Object.freeze([
  null,'欢迎上桌','准备好了','加油呀','收到','比心','辛苦啦','让我想想',
  '好运来','嗨','开局啦','明白了','冲呀','打得好','太棒了'
]);
export const poseNames=Object.freeze([
  null,'手册和心杖','自然站姿','挥翼举旗','举起对勾牌','抱着爱心','端起杯碟','捧起手册',
  '手持心杖','挥翼问候','手册和小旗','手册和对勾牌','举起小旗','挥翼举牌','挥翼举杖'
]);
export function validPose(k){return Number.isInteger(k)&&k>0&&k<poses.length;}
export function poseFile(k){return 'gege-'+String(validPose(k)?k:1).padStart(2,'0')+'.webp';}
export function gegeTurn(view,i){
  const e=view.event;
  if(view.phase==='over')return view.winner===i?13:5;
  if(view.seats[i].finished)return 5;
  if(e?.type==='challenge'&&e.target===i)return 6;
  if(e?.who===i){
    if(e.type==='uno'||e.says)return 14;
    if(e.type==='challenge')return e.ok?4:7;
    if(e.type==='draw'&&e.drawn>1)return 6;
    if(e.kind==='wild4'||e.kind==='wild')return 8;
    if(e.kind==='reverse')return 9;
    if(e.kind==='draw2')return 12;
    if(e.kind==='skip')return 11;
    if(e.type==='play')return 4;
  }
  if(e?.skip===i)return 2;
  return view.turn===i?7:1;
}
