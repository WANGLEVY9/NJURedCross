import { mountClimate as play } from '../studio.js';
import { box, txt, button, hint } from '../library.js';
import { compass } from '../scene.js';
import { tableFrame, sampleFrame, sceneCount } from './frame.js';
import { display } from './display.js';
import { privateDesk } from './private.js';
import { inspectModel, prepareTable } from './perspective.js';

const sampleDepartures=new Set(Array.from({length:sceneCount},(_,s)=>sampleFrame(13,s).left||[]).flat());

export function mountClimate(element,startWithExample=false){
  return play(element,{frame:tableFrame,view:display,prepare:prepareTable,privateDesk,example,startWithExample});
}

// Use the studio's single lifecycle for blur, visibility, focus, fullscreen and session recovery.
function example(playerCount,redraw,exit){
  let n=playerCount,scene=2,mode='table';
  const go=next=>{mode=next;redraw();};
  const show=()=>go('table');
  const home=()=>exit('home');
  function lock(){
    if(mode!=='cover')go('cover');
  }
  function privateGate(){
    const start=()=>exit('deal',{playerCount:n,scriptId:'blackout',seed:n===5?48:9,useHoarder:true});
    return box('cs-curtain ct-gate',compass(),txt('h2','协调员收回设备'),
      hint('请先停止投屏。按当前人数新开「断电之夜」，只有协调员可以看私桌。'),
      button('返回公开示例',show,'cs-glass','back'),
      button('已停止共享，进入 '+n+' 人私桌',start,'cs-gold','card'),
      button('自选剧本和种子',()=>exit('setup',{playerCount:n}),'cs-text'));
  }
  function view(){
    if(mode==='cover')return box('cs-curtain',compass(),txt('h2','已遮屏'),
      button('返回公开示例',show,'cs-gold','full'),button('返回大厅',home,'cs-text','back'));
    if(mode==='gate')return privateGate();
    if(mode==='model')return inspectModel(show);
    let present;
    const change=(d,step)=>{
      n=Math.min(13,Math.max(5,n+d));scene=(scene+step+sceneCount)%sceneCount;
      present(sampleFrame(n,scene),()=>{
        counter.querySelector('b').textContent=n+' 人局';
        counter.firstElementChild.disabled=n===5;
        counter.lastElementChild.disabled=n===13;
        position.textContent=(scene+1)+' / '+sceneCount;
      });
    };
    const count=(v,title)=>button(v>0?'＋':'−',()=>change(v,0),'ct-adjust','',
      {allowRepeat:true,aria:{label:title},disabled:n+v<5||n+v>13});
    const counter=box('ct-counter',count(-1,'减少人数'),txt('b',n+' 人局'),count(1,'增加人数'));
    const position=txt('span',(scene+1)+' / '+sceneCount);
    const footer=box('ct-footInner',
      button('返回大厅',home,'cs-text ct-home','back'),
      box('ct-controls',
        button('上一幕',()=>change(0,-1),'cs-text','back',{allowRepeat:true,aria:{label:'上一幕'}}),
        position,
        button('下一幕',()=>change(0,1),'cs-text','next',{allowRepeat:true,aria:{label:'下一幕'}})),
      button('私桌试玩',()=>go('gate'),'cs-gold','card'));
    const model=button('3D 看桌',()=>go('model'),'cs-glass ct-model','',
      {title:'打开可旋转的三维模型',aria:{label:'3D 看桌'}});
    return display(sampleFrame(n,scene),lock,{model,counter,footer,sampleDepartures,bind:fn=>{present=fn;}});
  }
  return {view,lock,get screen(){return mode==='gate'||mode==='cover'?'cover':'public';}};
}
