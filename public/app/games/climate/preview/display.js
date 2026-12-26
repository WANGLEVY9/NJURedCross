import { h } from '../../../core/dom.js';
import { box, txt, button, card } from '../library.js';
import { compass, symbol } from '../scene.js';
import { WEATHER } from '../data.js';
import { publicView } from '../screen.js';
import { arrange } from './perspective.js';

function outcome(f){
  if(f.ballot){
    const {round,top,out,tie}=f.ballot;
    return [txt('span','第 '+round+' 轮 · 最高 '+top+' 票'),txt('span',out?out+' 号离队':tie?'平票，无人离队':'无人离队')];
  }
  if(f.noVote)return '寒潮次日 · 暂停提名与表决';
  if(f.night)return '请听协调员口令';
  return f.left.length?'累计离队 '+f.left.length+' 人':'全员在场';
}

function seatStatus(node,seat,left){
  node.classList.toggle('ct-departed',!!left);
  node.setAttribute('aria-label',seat+' 号'+(left?'，已离队':''));
  const flag=node.querySelector('span');
  if(left&&!flag)node.querySelector('.ct-medal').append(txt('span','离队'));
  if(!left)flag?.remove();
}
function token(seat,left){
  const node=h('li',{class:'ct-token',data:{number:seat}},box('ct-medal',txt('b',seat)));
  seatStatus(node,seat,left);
  return node;
}

export function instrument(value){
  return box('ct-instrument',h('span',{class:'ct-meter',aria:{hidden:'true'}}),
    box('ct-reading',txt('span','社区韧性'),txt('strong',value+' / 4')));
}

function face(frame){
  const w=WEATHER[frame.weather];
  const phase=frame.over?(w?.name||'终局'):frame.title;
  const head=frame.over?frame.title:w?.name||(frame.night?'夜间观测':'等待翻牌');
  const plate=w?card(w.id):box('ct-cardBack',compass(),txt('b','气候哨兵'));
  return box('ct-core',
    box('ct-card',plate),
    box('ct-data',
      box('ct-when',symbol(frame.night?'moon':'sun'),txt('span',phase)),
      txt('h2',head),instrument(frame.resilience),
      h('p',{class:'ct-result'},outcome(frame))));
}

// The only possible source of identity cards here is the existing, explicitly confirmed final view.
export function display(frame, hide, demo=null){
  if(frame.identities)return publicView(frame,hide);
  const tokens=Array.from({length:frame.count},(_,i)=>token(i+1,frame.left?.includes(i+1)));
  const canvas=h('canvas',{class:'ct-surface',aria:{hidden:'true'}});
  const stage=h('section',{class:'ct-stage',aria:{label:'公开观测桌'}},canvas,
    h('ol',{class:'ct-order',aria:{label:frame.night?'围桌座号':'公开座位情况'}},tokens),face(frame));
  const title=box('ct-title',compass(),txt('span','气候哨兵'),txt('small',demo?'公开示例':'公开牌桌'));
  const total=txt('span',frame.count+' 人局','ct-total');
  const tag=demo?demo.counter:box('ct-liveCount',total,frame.left?txt('span','在场 '+(frame.count-frame.left.length)+' 人'):null);
  const foot=demo?demo.footer:button('结束展示并遮屏',hide,'cs-glass','cover');
  const {angle,refresh}=arrange(stage,canvas,tokens,false,frame.resilience,demo?.sampleDepartures);
  if(demo){
    // Keep the active public scene in place while the next artwork decodes. The demo
    // controls are the only callers. Any curtain, exit or newer request cancels a swap.
    const order=stage.querySelector('.ct-order');
    let latest=0;
    demo.bind(async(next,committed)=>{
      const id=++latest;
      const core=face(next),image=core.querySelector('img');
      if(image){
        try{await image.decode();}catch{image.remove();}
      }
      if(id!==latest||!stage.isConnected||document.hidden)return;
      while(tokens.length>next.count)tokens.pop().remove();
      while(tokens.length<next.count){
        const el=token(tokens.length+1,false);
        tokens.push(el);order.append(el);
      }
      tokens.forEach((node,i)=>seatStatus(node,i+1,next.left?.includes(i+1)));
      order.setAttribute('aria-label',next.night?'围桌座号':'公开座位情况');
      stage.querySelector('.ct-core').replaceWith(core);
      committed();
      refresh(next.resilience);
    });
  }
  const controls=box('ct-viewTools',demo?.model,angle,tag);
  const node=box('cs-public ct-public cs-alt'+(demo?' ct-demo':''),
    box('ct-top',title,controls),box('ct-bed',stage),box('ct-bottom',foot));
  return node;
}
