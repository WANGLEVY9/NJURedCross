import {h} from '../../core/dom.js';
import {box,txt,button,tool,hint,panel,row,art,card,select,label,explanation} from './library.js';
import {symbol} from './scene.js';
import {ROLES,ROLE_IDS,ICON,WEATHER,WEATHER_ART,NIGHT_ORDER,SCRIPTS} from './data.js';
import {firstNightAction,endFirstNight,nightAction,nightActor,nightStepInfo,dawn,eliminate,restoreSeat} from './engine.js';
import {dayPanel} from './sunlight.js';

const firstList=[
  ['friends','灾谣互认','请灾谣阵营睁眼，确认首领和同伴。确认后请闭眼。'],
  ['hoarder','囤积者','请囤积者睁眼，确认被替换的哨兵牌。'],
  ['disruptor','干扰者','请干扰者睁眼，指定一名玩家。'],
  ['puppeteer','推手','请推手睁眼，指定两名不同的其他玩家。'],
  ['evaluator','评估员','请评估员睁眼，查验一名其他玩家。'],
  ['dawn','黎明','所有人请睁眼。现在进入第一天。']
];
const alive=g=>g.players.filter(p=>!p.left);
const at=(g,id)=>g.players.find(p=>p.id===id);
const who=(g,role)=>alive(g).find(p=>p.role===role);
const tag=(s,cls='')=>txt('span',s,'cs-token '+cls);
const count=(p,n)=>String(p).padStart(2,'0')+' / '+String(n).padStart(2,'0');
function choices(app,key,desc,except=[],optional=false){
  const g=app.game,d=app.draft;
  const valid=alive(g).filter(p=>!except.includes(p.id));
  return select(desc,valid.map(p=>[p.id,p.name]),d[key],value=>{
    const part={[key]:value};
    if(key==='targetDraft' && value===d.targetDraft2)part.targetDraft2=null;
    app.setDraft(part);
  },optional?desc+'（可选）':desc);
}
// Find the actual call, even if the coordinator has since corrected a seat.
function callRecord(g,first,i){
  if(first){
    const key=i===3?'puppeteerFirst':firstList[i][0];
    return g.log.findLast(l=>l.firstSkipped===i||l.firstAction===key||
      (i===0&&l.day===0&&l.text==='灾谣互认已完成。'));
  }
  return g.log.findLast(l=>l.day===g.day&&(l.nightStep===i||l.skippedStep===i));
}
function callResult(entry){
  if(!entry)return '无操作记录';
  if(entry.kind==='skip')return '已跳过';
  if(!entry.actorSeat)return '已完成';
  return entry.actorSeat+' 号'+(entry.targetSeats?.length?' → '+entry.targetSeats.join('、')+' 号':'');
}
function passStart(app){
  const n=app.game.playerCount,seen=app.dealtSeats;
  if(app.remote)return box('cs-passStart',
    txt('b','已看牌 '+seen+' / '+n+' 人','cs-onlineHands'),
    hint('玩家在各自设备上领取身份牌。夜间目标与查验结果请用私密口令传递。'));
  return box('cs-passStart',
    button(seen===n?'已全部看牌':seen?'继续看牌 · '+(seen+1)+' 号':'逐人查看身份',
      app.passCards,'cs-passCards cs-glass','card',{disabled:seen===n}),
    hint(seen===n?'设备已收回，请全员闭眼。':seen?'已看 '+seen+' / '+n+' 人，盖牌后传递。':'先传设备看牌。已用纸牌可直接互认。'));
}
function callPanel(app,first){
  const g=app.game,d=app.draft,num=first?app.first:g.step;
  const info=first?null:nightStepInfo(g);
  const [key,name,say]=first?firstList[num]:[info.key,info.label,info.key==='dawn'?'天亮了。请大家睁眼。':
    info.key==='intel'?'请推手确认是否递交情报。':'请'+info.who+'睁眼，确认今晚的行动。'];
  const total=first?firstList.length:NIGHT_ORDER.length;
  const next=first?firstList[num+1]?.[1]:NIGHT_ORDER[num+1]?.label;
  const actor=first?who(g,key):nightActor(g,key);
  const borrowed=actor?.role==='psychologist' && actor?.inherited?.id===key;
  const prev=first?firstList[num-1]?.[1]:NIGHT_ORDER[num-1]?.label;
  const last=prev?callRecord(g,first,num-1):null;
  const actions=[];
  const submit=(type,more={})=>{
    if(first)app.transition(s=>{
      const prior=s.log.at(-1);
      firstNightAction(s,{type,targetId:d.targetDraft,targetId2:d.targetDraft2});
      if(s.log.at(-1)!==prior){
        const entry=s.log.at(-1);
        entry.actorSeat=actor.seat;
        entry.targetSeats=[d.targetDraft,d.targetDraft2].map(id=>at(g,id)?.seat).filter(Boolean);
      }
    },{command:{type:'first',move:type,targetId:d.targetDraft,targetId2:d.targetDraft2},first:true,clear:{targetDraft:null,targetDraft2:null}});
    else app.transition(s=>nightAction(s,{type,actorId:actor?.id,targetId:d.targetDraft,targetId2:d.targetDraft2,...more}),
      {command:{type:'night',move:type,targetId:d.targetDraft,targetId2:d.targetDraft2,...more}});
  };
  const skip=()=>first?app.transition(s=>{
    s.log.push({day:0,phase:'firstNight',kind:'skip',firstSkipped:num,text:'已跳过「'+name+'」。'});
  },{command:{type:'first',move:'skip'},first:true,clear:{targetDraft:null,targetDraft2:null}}):submit('ack');
  const finish=()=>app.ask(first?'首夜结束':'进入黎明',first?'请确认已完成互认和全部首夜口令。':'确认完成本夜口令后，公布离队情况。',()=>{
    app.transition(first?endFirstNight:dawn,{command:{type:first?'endFirst':'dawn'},cue:true,top:true});
  },first?'进入第一日':'进入白天');
  const pick=(need=1,extra=[])=>{
    const except=key==='disruptor'?extra:[actor?.id,...extra];
    actions.push(row(choices(app,'targetDraft','选择目标',except),
      need===1?null:choices(app,'targetDraft2','第二个目标',[...except,d.targetDraft],need==='optional')));
  };
  const confirm=(text='提交动作',type=key,disabled=false,extra={})=>button(text,()=>submit(type,extra),'cs-gold','',{disabled});
  const main=[];
  if(key==='friends'){
    actions.push(hint(app.remote?'灾谣玩家领取身份时可看到同伴座号。请勿在公开讨论中读出席位。':'请全部玩家先闭眼。仅向灾谣阵营示意，避免在场上读出席位。'),
      row(alive(g).filter(p=>p.team==='evil').map(p=>tag(p.name+' · '+ROLES[p.role].name))));
    const acknowledge=()=>app.transition(s=>{
      s.log.push({day:0,phase:'firstNight',kind:'info',firstAction:'friends',text:'灾谣互认已完成。'});
    },{command:{type:'first',move:'friends'},first:true});
    main.push(button('已完成互认',()=>{
      if(app.remote&&app.dealtSeats<g.playerCount){
        app.ask('尚未全部看牌','还有 '+(g.playerCount-app.dealtSeats)+' 位玩家未确认。确认已完成互认？',acknowledge,'确认已完成','等待玩家');
      }else if(app.dealtSeats>0&&app.dealtSeats<g.playerCount){
        app.ask('尚未全部看牌','还有 '+(g.playerCount-app.dealtSeats)+' 位未看牌。确认已用纸牌等方式分发剩余身份并完成互认？进入下一步后将关闭传牌入口。',acknowledge,'确认已完成','返回继续看牌');
      }else acknowledge();
    },'cs-gold','check'));
  }else if(key==='dawn'){
    // 与上一步共用触点。连点可以打开确认框，真正推进日期仍需单独确认。
    main.push(button(first?'结束首夜':'进入黎明',finish,'cs-gold','sun',{allowRepeat:true}));
  }else{
    if(!actor||actor.left)actions.push(hint('没有在场的对应角色。仍请读完口令，留出相同时间后跳过。'));
    else if(info?.cancelled)actions.push(txt('p','受天气限制，本次行动取消。照常读出口令后跳过。','cs-warn'));
    else if((actor.poisoned||actor.marked)&&!['stationchief','empath','inspector','reviewer','evaluator','intel'].includes(key)){
      actions.push(hint('能力当前失效。仍读完整口令，留出响应时间后跳过。'));
    }else{
      if (actor.role==='intern') actions.push(hint('按假面唤醒实习生。只向本人提供模拟结果。'));
      if (borrowed) actions.push(hint('心理师已获得'+name+'的能力，仅可实际发动一次。'));
      actions.push(box('cs-actor',art(ICON(actor.role)),box('',txt('b',actor.name+' · '+ROLES[actor.role].name),
        hint(ROLES[borrowed||actor.role==='intern'?key:actor.role].ability))));
      switch(key){
        case 'hoarder':
          actions.push(hint(g.secret.hoarderSwap?'向本人展示「'+ROLES[g.secret.hoarderSwap.removed].name+'」。':'本次没有替换。'));
          main.push(confirm('已秘密展示'));break;
        case 'guardian':
          pick(['heatwave','thunderstorm'].includes(g.weather.current)?'optional':1,g.night.guardedPrev);
          main.push(confirm('确认守护',key,!d.targetDraft));break;
        case 'puppeteer':
        case 'stationchief':{
          const two=first||key==='stationchief';
          pick(two?2:1);
          main.push(confirm(two?'查验两人':'查验目标',first?'puppeteerFirst':key,!d.targetDraft||(two&&!d.targetDraft2)));
          break;
        }
        case 'evaluator':
        case 'disruptor':
        case 'inspector':
        case 'reinforce':
          pick(1,key==='reinforce'?[g.night.reinforcedPrev]:[]);
          main.push(confirm('提交动作',key,!d.targetDraft));break;
        case 'reviewer':{
          const options=g.players.filter(p=>p.id!==actor.id&&(!p.left||(p.leftDay===g.day&&['convert','bomb'].includes(p.leftReason))));
          actions.push(row(select('选择目标',options.map(p=>[p.id,p.name+(p.left?'（今夜离队）':'')]),d.targetDraft,v=>app.setDraft({targetDraft:v}),'选择目标')));
          main.push(confirm('提交动作',key,!d.targetDraft||(actor.uses.reviewer||0)>=2));break;
        }
        case 'leader':{
          const marking=g.leaderType==='thunder';
          pick(1,marking?(g.night.markedPrev||[]):[]);
          main.push(confirm(marking?'标记目标':'蛊惑目标',key,!d.targetDraft,{choice:marking?'mark':'convert'}));
          if(!marking&&!actor.succeeded&&!g.leaderSelfBombUsed)main.push(button('自爆',()=>app.ask('确认自爆','自爆将替代本夜蛊惑，首领立即离队，可能触发接任或终局。',()=>submit('bomb',{choice:'bomb'}),'确认自爆'),'cs-danger'));
          break;
        }
        case 'repairer':main.push(confirm('发动抢修','repair',Boolean(actor.uses.repair)));break;
        case 'preacher':main.push(confirm('预告宣讲 · 剩 '+(3-(actor.uses.preach||0))+' 次','preach',(actor.uses.preach||0)>=3));break;
        case 'observer':{
          const upcoming=g.weather.deck.slice(0,2);
          if(!upcoming.length || actor.uses.observer>=2)actions.push(hint('没有可查看的天气或次数已用尽，请跳过。'));
          else{
            actions.push(hint('仅向本人展示即将出现的天气。'+upcoming.map(id=>WEATHER[id].name).join(' → ')));
            main.push(confirm('查看并保持顺序','observe'),confirm('查看并交换','observe',upcoming.length<2,{swap:true}));
          }
          break;
        }
        case 'empath':main.push(confirm('查验左右邻座'));break;
        case 'recorder':{
          const others=g.players.filter(p=>p.left&&p.leftReason!=='execution');
          const executed=g.players.some(p=>p.left&&p.leftReason==='execution'&&p.leftDay===g.day);
          if(others.length&&!actor.uses.recordOther)actions.push(row(select('其他离队者',others.map(p=>[p.id,p.name]),d.targetDraft,v=>app.setDraft({targetDraft:v}),'选择其他离队者')));
          if(!executed)actions.push(hint('上一个白天没有处决记录。'));
          main.push(confirm('查处决者','record',!executed||Boolean(actor.uses.recordExec),{choice:'execution',targetId:null}),
            confirm('查其他离队者','record',!d.targetDraft||Boolean(actor.uses.recordOther),{choice:'other'}));break;
        }
        case 'psychologist':main.push(confirm('获取能力','psych'));break;
        case 'intel':{
          if(g.day!==1||g.night.intelSubmitted){actions.push(hint('没有可提交的情报，请按相同节奏读完并跳过。'));break;}
          const other=alive(g).filter(p=>p.id!==actor.id);
          const guess=d.fnPick.intel||{};
          actions.push(box('cs-ballots',other.map(p=>h('label',null,p.name,select(p.name+'的推断',ROLE_IDS.map(id=>[id,label(id)]),guess[p.id],v=>{
            app.setDraft({fnPick:{...d.fnPick,intel:{...guess,[p.id]:v}}});
          },'推断身份')))));
          const records=other.map(p=>({id:p.id,role:guess[p.id]}));
          main.push(confirm('递交所有推断','intel',records.some(i=>!i.role),{guess:records}));break;
        }
      }
    }
    main.push(button('跳过本步',skip,'cs-skip','next'));
  }
  const done=first?firstList.map(t=>t[1]):NIGHT_ORDER.map(t=>t.label);
  const controls=box('cs-nightFoot',
    txt('span',name+' · '+count(num+1,total),'cs-callName'),
    button('上一项',()=>app.inspect('previous'),'cs-text','back',{disabled:!prev,title:'查看上一项，不重复执行'}),
    box('cs-mainActions',...main),
    app.remote?button('房间',()=>app.inspect('netRoom'),'cs-text','link'):button('暂存',()=>app.ask('暂存并遮屏',app.saving?'本标签页已开启恢复。当前口令和未提交的选择都会保留，刷新后请手动恢复。':
      '当前口令和选择会留在本页。未开启本标签页恢复，刷新或关闭会丢失对局。',()=>{app.persist();app.conceal();},'暂存并遮屏','继续主持'),'cs-text','archive'));
  const panel=box('cs-callPanel',
    key==='friends'?passStart(app):null,
    box('cs-callTop',txt('span',first?'首夜口令':'夜间口令'),txt('b',count(num+1,total))),
    box('cs-track',done.map((t,i)=>h('i',{class:i===num?'is-now':i<num?'is-done':'',title:t}))),
    prev?box('cs-previous',txt('span','上一项'),box('',txt('b',prev+' · '+callResult(last)),
      last&&last.kind!=='skip'?txt('p',last.text):null)):null,
    txt('h2',name),txt('p',say,'cs-say'),
    box('cs-nextStep',txt('b','接下来　'+(next||'翻天气'))),
    ...actions,
    h('details',{class:'cs-schedule'},h('summary',null,'查看全部口令'),box('cs-orders',done.map((t,i)=>{
      const op=i<num?callRecord(g,first,i):null;
      return txt('span',t+' · '+(i<num?callResult(op):i===num?'当前':'待处理'),i===num?'cs-current':'');
    }))),
    first||key==='dawn'?null:button('提前进入黎明',()=>app.ask('提前进入黎明','尚有 '+(total-num-1)+' 个夜间步骤未处理。确认跳过剩余步骤？',()=>{
      app.transition(s=>{while(s.step<NIGHT_ORDER.length-1)nightAction(s,{type:'ack'});dawn(s);},{command:{type:'early'},cue:true});
    },'跳过并进入白天'),'cs-text cs-early'));
  return {panel,controls};
}

export function previousCall(app){
  const g=app.game,first=g.phase==='firstNight';
  const i=(first?app.first:g.step)-1;
  const last=callRecord(g,first,i);
  const name=first?firstList[i][1]:NIGHT_ORDER[i].label;
  return box('cs-ask',txt('h2','上一项 · '+name),txt('p',callResult(last)),
    last?txt('p',last.text):null,hint('仅供核对，当前口令和选择保持不变。'),
    row(button('返回当前口令',app.close,'cs-gold')));
}

function roster(app){
  const g=app.game;
  return box('cs-roster',
    box('cs-rosterHead',txt('h3','魔典座位'),txt('span','身份仅协调员可见')),
    box('cs-players cs-n'+g.playerCount,g.players.map(p=>{
      const role=ROLES[p.role];
      const flags=[p.left?'离队':'',p.marked&&!p.left?'标记':'',p.poisoned&&!p.left?'中毒':'',g.leader===p.id&&!p.left?'首领':''].filter(Boolean);
      return button([
        card(p.role),box('cs-seatName',txt('b',p.seat),txt('span',role.name),flags.length?txt('small',flags.join(' · ')):null)
      ],()=>{app.selected=p.id;app.inspect('seat');},'cs-person '+role.category+(p.left?' is-out':''),'',{aria:{label:p.name+' '+label(p.role)+' '+flags.join(' ')},data:{seat:p.seat}});
    })),
    box('cs-mini',button('秘密记录与日志',()=>app.inspect('history'),'cs-text','book'),
      button(app.remote?'声音与画面':'会话恢复',()=>app.inspect('storage'),'cs-text','archive')));
}
export function seatInfo(app){
  const g=app.game,p=at(g,app.selected);
  return box('cs-seatInfo',txt('b',p.name+' · '+(p.left?'已离队':'在场')),explanation(p.role,app.zoom),
    p.inherited?hint('已继承'+ROLES[p.inherited.id].name+'能力 · '+(p.uses.inherited?'已经发动':'从下一普通夜开始可用')):null,
    g.secret.internSeat===p.id?hint('只向实习生本人展示假面「'+ROLES[p.displayRole].name+'」。'):null,
    g.winner?null:app.remote?.state.ballot?hint('表决进行中，请先结算或撤回表决。'):button(p.left?'恢复在场':'设为离队',()=>app.ask(p.left?'恢复在场':'确认离队',
      p.left?'仅恢复在场状态，技能、接任和韧性结算保持不变。':p.name+' 将立即离队，可能触发接任或终局。',
      ()=>app.transition(s=>p.left?restoreSeat(s,p.id):eliminate(s,p.id),{command:{type:p.left?'restore':'eliminate',targetId:p.id},top:true})),p.left?'':'cs-danger'));
}
export function historyView(app){
  const g=app.game,secret=g.secret;
  return box('cs-history',txt('h2','主持日志'),
    panel('本局秘密记录',hint('种子 '+g.seed+'  ·  '+SCRIPTS[g.scriptId].name),
      txt('p','站长误报对象　'+(at(g,secret.misreport)?.name||'无')),
      secret.internSeat?txt('p','实习生　'+at(g,secret.internSeat).name+' · 假面 '+ROLES[secret.internMask].name):null,
      secret.hoarderSwap?txt('p','囤积者替换　'+ROLES[secret.hoarderSwap.removed].name+' → '+ROLES[secret.hoarderSwap.added].name):null,
      hint('掮客接任'+(g.brokerQualified?'已用':'未用')+' · 推手后备'+(g.pusherQualified?'已获':'未获')+' · 首领自爆'+(g.leaderSelfBombUsed?'已用':'未用')),g.intel4?txt('p',g.intel4):null),
    txt('h3','最近 '+g.log.length+' 条记录'),
    g.log.slice().reverse().map(l=>box('cs-entry',txt('span',l.day===0?'首夜':(l.phase==='day'?'日':'夜')+' '+l.day),txt('p',l.text))));
}
export function host(app){
  const g=app.game,w=WEATHER[g.weather.current];
  const visible=alive(g).length;
  const phase=g.winner?'已终局':g.phase==='firstNight'?'首夜':'第 '+g.day+(g.phase==='day'?' 天':' 夜');
  const result=app.lastSummary;
  const call=!g.winner&&g.phase!=='day'?callPanel(app,g.phase==='firstNight'):null;
  const panel=box('cs-host',
    box('cs-strip',
      box('cs-level',symbol(g.phase==='day'?'sun':'moon'),txt('b',phase),txt('span',SCRIPTS[g.scriptId].name)),
      box('cs-hp',txt('span','韧性'),[1,2,3,4].map(n=>h('i',{class:n<=g.resilience?'is-on':''})),txt('b',g.resilience+' / 4')),
      box('cs-weatherTag',w?button([art(WEATHER_ART(w.id)),w.name],()=>app.inspect(w.id),'cs-text'):txt('span',g.day?'待翻天气':'首夜无天气')),
      txt('span','在场 '+visible+' / '+g.playerCount)),
    box('cs-hostGrid',roster(app),
      box('cs-run',
        g.winner?box('cs-finale',card(g.leaderType),txt('h2',g.winner==='community'?'社区阵营获胜':'灾谣阵营获胜'),txt('p',g.winReason),
          hint('本页仍是私屏。终局需另行确认后才会公开身份。'),
          row(button('查看复盘',()=>app.inspect('history'),'cs-gold'),button('终局展示',app.conceal,'','cover')),button('再开一局',app.remote?app.rematch:()=>app.go('setup'),'cs-text')):
          g.phase==='day'?dayPanel(app):call.panel,
        result&&(g.phase==='night'||g.winner)?h('details',{class:'cs-summary',open:g.step===0},
          h('summary',null,'第 '+result.day+' 天结算　韧性 '+result.before+' → '+result.after),
          result.lines.map(t=>hint(t)),hint('当日离队　'+(result.left?.length?result.left.map(n=>n+' 号').join('、'):'无'))):null)));
  return {panel,controls:call?.controls};
}
