import { h } from '../../../core/dom.js';
import { box, txt, button, art, label } from '../library.js';
import { ICON, ROLES } from '../data.js';
import { arrange } from './perspective.js';
import { instrument } from './display.js';

// The ordinary form remains the authority for eligible seats. Clicking a shield
// changes its existing select, but never calls a settlement or submits an action.
function draftControls(panel,day){
  const find=name=>panel.querySelector('select[aria-label="'+name+'"]');
  const first=day?find('提名者'):find('选择目标')||find('其他离队者');
  if(!first)return [];
  const second=day?find('被提名者'):find('第二个目标')||find('第二个目标（可选）');
  return [first,second].filter(Boolean);
}
function pick(select,id){
  if(!select?.isConnected)return;
  select.value=id;
  select.dispatchEvent(new Event('change',{bubbles:true}));
}
function plate(app,p,picking,selected,available,active){
  const g=app.game,role=ROLES[p.role];
  const flags=[p.left?'离队':'',p.marked&&!p.left?'标记':'',p.poisoned&&!p.left?'中毒':'',
    g.leader===p.id&&!p.left?'首领':''].filter(Boolean);
  const desc=[p.seat+' 号',label(p.role),...flags].join(' ');
  const status=selected>=0?String(selected+1):flags[0];
  const disabled=picking&&selected<0&&!available;
  const activate=()=>{
    if(!picking){app.selected=p.id;app.inspect('seat');return;}
    if(selected>=0)return pick(active[selected],'');
    pick(active.find(s=>!s.value),p.id);
  };
  const cls=['cs-person','ct-shield',role.category,p.left?'is-out':'',selected>=0?'ct-chosen':'',
    flags.length?'ct-flagged':''].join(' ');
  return button([art(ICON(p.role),'','ct-badge'),
    box('ct-tag',txt('b',p.seat),txt('span',role.name)),
    status?txt('small',status):null],activate,cls,'',{
    disabled,data:{seat:p.seat},title:desc,
    aria:{label:desc,...(picking?{pressed:String(selected>=0)}:{})}
  });
}

export function privateDesk(app,panel){
  const g=app.game,day=g.phase==='day';
  const list=panel.querySelector('.cs-roster');
  panel.classList.add('ct-host');
  const mobileSwitch=button(app.seeTable?'返回流程':'3D 私桌',()=>{
    app.seeTable=!app.seeTable;app.render(true);
  },'cs-glass ct-mobileSwap',app.seeTable?'back':'card');
  panel.querySelector('.cs-strip').append(mobileSwitch);
  panel.classList.toggle('ct-seatView',Boolean(app.seeTable));
  if(app.seeTable)panel.prepend(box('ct-mobileBar',
    button('返回流程',()=>{app.seeTable=false;app.render(true);},'cs-text','back'),
    txt('b','协调员私桌'),
    button('遮屏',app.conceal,'cs-danger','cover',{aria:{label:'私桌遮屏'}})));
  const options=draftControls(panel,day);
  const current=[g.phase,g.day,day?g.dayState.voteRound:g.phase==='firstNight'?app.first:g.step].join('/');
  const picking=options.length>0&&app.pickAt===current;
  const targetLabel=day?'点选提名':'点选目标';
  const switchList=button(app.listMode?'返回私桌':'卡牌列表',()=>{
    app.listMode=!app.listMode;app.pickAt=null;app.render(true);
  },'cs-text ct-switch',app.listMode?'back':'card',{allowRepeat:true});
  if(app.listMode){
    list.querySelector('.cs-rosterHead').append(switchList);
    return;
  }
  const mode=options.length?button(picking?'改为查牌':targetLabel,()=>{
    app.pickAt=picking?null:current;app.render();
  },'ct-target '+(picking?'is-picked':'cs-glass'),'',{aria:{pressed:String(picking)},allowRepeat:true}):null;
  const next=options.find(s=>!s.value);
  const eligible=new Set([...next?.options||[]].filter(o=>!o.disabled&&o.value).map(o=>o.value));
  const targets=options.map(s=>s.value);
  const seatDigits=targets.map(id=>g.players.find(p=>p.id===id)?.seat);
  const selected=seatDigits.filter(Boolean);
  const nodes=g.players.map(p=>plate(app,p,picking,picking?targets.indexOf(p.id):-1,eligible.has(p.id),options));
  const canvas=h('canvas',{class:'ct-surface',aria:{hidden:'true'}});
  const title=g.winner?'本局结束':day?'第 '+g.day+' 天':panel.querySelector('.cs-callPanel h2')?.textContent||'夜间观测';
  const guide=picking?(next?next.getAttribute('aria-label'):'已选定，请核对'):'点座位查牌';
  const readout=selected.length?selected.join(day?' → ':'、')+' 号':'尚未选择';
  const center=box('ct-privateCore',txt('span','协调员私桌','ct-coord'),
    txt('strong',title),instrument(g.resilience),
    picking?txt('b',readout):null,txt('span',guide,'ct-use'));
  const stage=box('ct-stage ct-privateStage',canvas,...nodes,center);
  const log=button('日志',()=>app.inspect('history'),'cs-text ct-log','book',
    {title:'秘密记录与日志',aria:{label:'秘密记录与日志'}});
  const {angle}=arrange(stage,canvas,nodes,true,g.resilience);
  const head=box('ct-privateHead',txt('h3','魔典座位'),box('ct-switches',angle,mode,switchList,log));
  const desk=box('cs-roster ct-private',head,stage);
  list.replaceWith(desk);
}
