import {box,txt,button,hint,card,label} from './library.js';
import {compass} from './scene.js';
import {ROLES} from './data.js';

// Decode a requested face in the same paint as its caption. This is only called
// after the player flips or the coordinator confirms, never on the hand-off screen.
function visibleCard(role){
  const node=card(role);
  node.querySelector('img').decoding='sync';
  return node;
}

export function handView(frame, flip, next, back, reread=false) {
  const {seat,total,role}=frame;
  if(!seat)return box('cs-curtain',compass(),txt('h2','全部看完'),
    hint(total+' 位玩家已盖牌，请将设备交还协调员。'),button('由协调员收回',back,'cs-gold','back'));
  if(!role)return box('cs-curtain cs-handoff',compass(),txt('h2','请交给 '+seat+' 号'),
    hint('共 '+total+' 人。请独自看牌，盖好再传递。'),
    button('我是 '+seat+' 号，查看身份',flip,'cs-gold','card',{allowRepeat:reread}),
    button('暂停并交还协调员',back,'cs-text','back'));
  const art=box('cs-privateArt',visibleCard(role));
  // The heading below already names this face. Keep focus on the neutral seat label.
  art.setAttribute('aria-hidden','true');
  return box('cs-private',
    box('cs-privateBody',art,
      box('cs-privateText',txt('span',seat+' 号 · 仅本人可见'),
        txt('h2',label(role)),txt('p',ROLES[role].ability))),
    box('cs-privateFoot',button(seat===total?'盖牌并交还协调员':'盖牌，交给下一位',next,'cs-gold','cover')));
}

export function cover(display,back,reveal){
  return box('cs-curtain',compass(),txt('h2','已遮屏'),
    hint('现在可以连接投影。公开展示不含身份、夜间操作或个人投票。'),
    button('确认公开展示',display,'cs-gold','full'),
    reveal?button('公开全部身份',reveal,'cs-glass','card'):null,
    button('收回设备，返回主持页',back,'cs-text','back'));
}

export function publicView(frame,hide){
  const reveal=Array.isArray(frame.identities);
  const body=box('cs-publicBody',box('cs-publicName',compass(),txt('span','气候哨兵')),
    box('cs-projection',!reveal&&frame.weather?box('cs-projectionCard',card(frame.weather)):null,
      box('cs-projectionInfo',txt('h2',frame.title),...frame.rows.map(s=>txt('p',s)))),
    reveal?box('cs-unveil',frame.identities.map(({seat,role})=>box('cs-finalSeat',
      visibleCard(role),txt('b',seat+' 号'),txt('span',label(role))))):null);
  body.tabIndex=0;
  body.setAttribute('role','region');
  body.setAttribute('aria-label','公开内容');
  return box('cs-public'+(reveal?' cs-endReveal':''),body,
    button('结束展示并遮屏',hide,'cs-glass','cover'));
}
