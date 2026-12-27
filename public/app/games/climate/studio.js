import {h} from '../../core/dom.js';
import {createGame,ballotCandidates,activeVotes} from './engine.js';
import {saveSession,publicFrame,handFrame,hasSession,readSession,clearSession,privacyNotice,restoreNotice} from './session.js';
import {box,txt,button,tool,hint,splash,setup,setupFoot,catalogue,explanation,rules,card,lightCards} from './library.js';
import {storm,atmosphere,compass} from './scene.js';
import {host,seatInfo,historyView,previousCall} from './host.js';
import {cover,publicView,handView} from './screen.js';
import {WEATHER} from './data.js';

const defaultDraft=()=>({
  voteDraft:{},targetDraft:null,targetDraft2:null,nomFrom:null,nomTo:null,
  evacTarget:null,partnerTarget:null,fnPick:{disruptor:null,puppeteerA:null,puppeteerB:null,evaluator:null}
});
const tabs=[['setup','开局设置'],['grimoire','魔典主持'],['roles','角色图鉴'],['weather','天气图鉴'],['rules','玩法说明']];

export function mountClimate(element, projection = {frame:publicFrame,view:publicView}) {
  const root=h('div',{class:'cs-app'});
  const unlight=lightCards(root);
  const audio=atmosphere(),motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let disposeRain=null,disposed=false,screen='host',view='home',saving=false,cached=false;
  let popup=null,focusReturn=null,message='',previousY=0,stopMotion=motion.matches,revealed=false;
  let reread=false,example=null,projectionRequest=null,paused=document.hidden;
  const app={
    zoom:id=>{popup={id:'zoom',artId:id,parent:popup};renderOverlay();},
    game:null,draft:defaultDraft(),filter:'all',config:{playerCount:8,seed:1,scriptId:'firstWave',useHoarder:true},
    error:'',lastSummary:null,logOpen:false,first:0,dealtSeats:0,passCards,
    get saved(){return cached;},get saving(){return saving;},
    online:null,get remote(){return app.online?.client.current;},send,rematch,
    go,deal,restore,render,inspect,ask,transition,notify,conceal,persist,
    openTable:projection.example?openTable:null,
    close:()=>{popup=popup?.parent||null;renderOverlay();},
    set:part=>{Object.assign(app.config,part);render();},
    changeFilter:key=>{app.filter=key;render(true);},
    setDraft:values=>{Object.assign(app.draft,values);persist();render();},
    candidateIds:()=>ballotCandidates(app.game),
    tools:()=>[
      tool(audio.on?'关闭声音':'开启声音',audio.on?'sound':'muted',()=>{
        try{audio.toggle();refreshTools();}catch{notify('浏览器暂不支持音效。');}
      },audio.on),
      tool(stopMotion?'开启动效':'减少动态效果',stopMotion?'still':'motion',()=>{stopMotion=!stopMotion;refreshTools();},stopMotion),
      document.fullscreenEnabled?tool(document.fullscreenElement?'退出全屏':'全屏','full',async()=>{
        try{if(document.fullscreenElement)await document.exitFullscreen();else await root.requestFullscreen();}
        catch{notify('当前环境无法全屏。');}
      }):null]
  };
  // Keep the offline save and the online seat separate. A rejoining coordinator
  // always lands behind the curtain, even when a private action is in flight.
  let pending=null,notice='';
  app.online=projection.connect?.(root,app,{
    changed:receiveTable,status:()=>feedback(),ended:finishRoom,
    pause:()=>{app.online.client.stop();finishRoom('');}
  });
  if(app.online?.invited)view='online';
  function feedback(){
    const node=root.querySelector(':scope > .cs-netFeedback');
    if(node)node.textContent=app.online.client.status||notice;
  }
  function finishRoom(reason){
    if(disposed)return;
    pending=null;popup=null;focusReturn=null;revealed=false;
    app.game=null;app.first=app.dealtSeats=0;app.lastSummary=null;app.draft=defaultDraft();
    app.error=reason;notice='';screen='host';go('home');
  }
  async function send(action,options={}){
    const table=app.remote;
    if(disposed||!table||document.hidden||!['host','player'].includes(screen))return;
    popup=null;renderOverlay();
    if(!action||pending||app.online.client.busy){
      notice=action?'上一步正在提交，请稍候。':'请在当前联机界面操作。';feedback();return;
    }
    const job=pending={options,revision:table.revision};
    notice='';feedback();
    try{
      if(action.type==='rematch')await app.online.client.post('rematch');
      else await app.online.client.post('act',{action});
    }catch(err){
      if(pending===job){notice=err.message;feedback();}
    }finally{if(pending===job)pending=null;}
  }
  function rematch(){
    ask('再开一局','沿用房间与座位，清空上局口令并重新发牌。请先确认所有人在线。',()=>send({type:'rematch'}),'重新发牌','取消');
  }
  function receiveTable(next,previous){
    if(disposed)return;
    const state=next.state;
    if(!state){
      if(screen!=='room'){popup=null;screen='room';view='online';app.error='';render(true);}
      return;
    }
    const started=!previous?.state||previous.round!==next.round;
    const moved=next.revision!==previous?.revision;
    if(started){
      popup=null;focusReturn=null;revealed=false;app.error='';notice=message='';
      app.lastSummary=null;app.draft=defaultDraft();
    }
    if(next.seat){
      const before=previous?.state;
      if(started||app.online.boardKey(state)!==app.online.boardKey(before)){
        screen='player';
        const confirming=popup?.command==='nominate'&&state.canNominate&&state.day===before?.day&&
          state.evacuated===before?.evacuated&&state.nominations.length>before.nominations.length;
        if(next.phase==='over'||(popup?.id==='netCard'&&state.role!==before?.role)||
            (!confirming&&!['netNotes','netRoom','netCard'].includes(popup?.id)))popup=null;
        notice='';render(started||before?.phase!==state.phase);
      }
    }else{
      app.first=state.first;app.dealtSeats=state.seen.length;
      if(started){
        app.game=state.game;view='grimoire';
        screen=!previous||paused||document.hidden||screen==='cover'||screen==='public'?'cover':'host';
        render(true);
      }else if(moved){
        const options=pending?.revision===previous.revision?pending.options:{};
        notice='';
        commit(state.game,app.game,options);
      }
    }
    app.online.sync(next,previous);
  }
  try { cached=hasSession();if(cached){screen='restore';view='home';} }
  catch {app.error='浏览器限制了会话存储，仍可在此设备上正常主持。';}
  // The example is available only before dealing. It receives no game, draft or saved data.
  function openTable(){
    if(disposed||app.game||cached||screen!=='host'||view!=='home'||!projection.example)return;
    example=projection.example(app.config.playerCount,()=>render(true),(next,config)=>{
      if(disposed||!example||app.game||cached||document.hidden)return;
      example=null;screen='host';
      if(config)Object.assign(app.config,config);
      if(next==='deal')deal();
      else go(next);
    });
    if(document.hidden)example.lock();else render(true);
  }
  function go(next) {
    if (next==='grimoire'&&!app.game) return;
    if (app.remote&&['setup','home','online'].includes(next)) return;
    if (view==='online'&&next==='home'&&app.online?.client.busy)return;
    popup=null;message='';view=next;
    render(true);
  }
  function notify(text){
    message=text;render();
  }
  function inspect(id){
    if(!popup)focusReturn=document.activeElement;
    popup={id};
    renderOverlay();
  }
  function ask(title,text,yes,accept='确认',cancel='返回修改',command='') {
    if(!popup)focusReturn=document.activeElement;
    popup={id:'confirm',title,text,yes,accept,cancel,command};
    renderOverlay();
  }
  function persist(){
    if (!app.game || !saving || disposed || app.remote) return;
    try{
      saveSession({...app.dealt,...app.draft,game:app.game,progress:{first:app.first,lastSummary:app.lastSummary,dealtSeats:app.dealtSeats}});
      cached=true;
    }catch{
      saving=false;
      app.error='未能保存新进度，当前局仍可继续。重新开启前请留意旧记录。';
    }
  }
  function restore(){
    try{
      const d=readSession();
      app.config={playerCount:d.playerCount,scriptId:d.scriptId,seed:d.seed,useHoarder:d.useHoarder};
      app.dealt={...app.config};
      app.draft=Object.fromEntries(Object.keys(defaultDraft()).map(k=>[k,d[k]]));
      app.game=d.game;app.lastSummary=d.progress?.lastSummary||null;
      app.dealtSeats=d.progress?.dealtSeats??0;
      app.first=d.progress?.first??Math.max(0,...d.game.log.map(entry=>{
        if(Number.isInteger(entry.firstSkipped))return Math.min(5,entry.firstSkipped+1);
        if(entry.text==='灾谣互认已完成。')return 1;
        return ['friends','hoarder','disruptor','puppeteerFirst','evaluator'].indexOf(entry.firstAction)+1;
      }));
      saving=true;app.error='';screen='host';go('grimoire');
    }catch{
      app.error='记录已损坏或版本不兼容，未替换当前对局。';popup=null;render();
    }
  }
  function clear(){
    ask('清除恢复记录','仅删除本标签页保存的身份、日志和输入。正在主持的对局可以继续。',()=>{
      try{clearSession();saving=cached=false;app.error='';if(screen==='restore')screen='host';}
      catch{app.error='无法清除，请检查浏览器的存储权限。';}
      render();
    },'确认清除','取消');
  }
  function deal(){
    const begin=()=>{
      if(!Number.isInteger(app.config.seed)||app.config.seed<1||app.config.seed>4294967295) return notify('请输入 1 到 4294967295 之间的整数种子。');
      app.dealt={...app.config};app.game=createGame(app.dealt);app.first=0;app.draft=defaultDraft();
      app.seeTable=false;app.listMode=false;app.pickAt=null;
      app.lastSummary=null;app.logOpen=false;app.dealtSeats=0;app.error='';persist();
      audio.bell();go('grimoire');
    };
    if(app.game && !app.game.winner) return ask('重新发牌','当前对局尚未结束，重新发牌会清空当前进度。',begin,'重新发牌','保留本局');
    begin();
  }
  function transition(action,options={}){
    const g=app.game;
    if(disposed||!g||g.winner||screen!=='host')return;
    if(app.remote)return send(options.command,options);
    const copy=structuredClone(g);
    const prior=copy.log.at(-1);
    action(copy);
    if(prior===copy.log.at(-1))return notify(options.invalid||'这一步没有生效，请核对目标、在场状态、天气和剩余次数。');
    commit(copy,g,options);
  }
  function commit(copy,g,options){
    const changed=copy.phase!==g.phase||copy.step!==g.step||copy.day!==g.day;
    if(changed||copy.winner||copy.dayState.voteRound!==g.dayState.voteRound)app.draft=defaultDraft();
    if(copy.phase==='day'){
      app.draft.voteDraft=activeVotes(copy,app.draft.voteDraft);
      if(copy.dayState.result?.round===copy.dayState.voteRound)app.draft.voteDraft={};
    }
    if(options.clear)Object.assign(app.draft,options.clear);
    if(options.first&&!app.remote)app.first++;
    if (g.phase==='day' && (copy.phase==='night'||copy.winner)) {
      const newItems=copy.log.slice(g.log.length);
      const left=copy.players.filter(p=>p.left&&p.leftDay===g.day);
      app.lastSummary={day:g.day,before:g.resilience,after:copy.resilience,
        lines:newItems.filter(l=>['summary','death','win','weather','ambassador','preach','info','intel'].includes(l.kind)).map(l=>l.text),
        left:left.map(p=>p.seat)};
    }
    app.game=copy;
    if(!app.remote||copy.winner||!['netRoom','netNotes'].includes(popup?.id))popup=null;
    message=options.message||'';
    if(screen==='cover')return;
    if(options.cue&&screen==='host'&&!document.hidden)audio.bell();
    persist();render(changed||copy.winner||options.first||options.top);
    if(options.weather&&screen==='host'&&!document.hidden&&!popup)inspect('flip');
  }
  function passCards(){
    if(app.remote||screen!=='host'||app.first!==0||!handFrame(app.game,app.dealtSeats))return;
    ask('逐人查看身份','请先停止投屏。每位玩家独自翻牌，盖好后再传递设备。切出页面会自动盖牌。'+
      (saving?'本标签页保留主持记录，请只在可信设备上使用。':''),()=>{
      screen='handoff';reread=false;focusReturn=null;message='';render(true);
    },'开始传递','取消');
  }
  function conceal(){
    if(disposed||!app.game)return;
    // A quick second tap may reopen the same interrupted card, never a new seat.
    reread=screen==='identity';
    screen=screen==='identity'||screen==='handoff'?'handoff':'cover';
    popup=null;message='';focusReturn=null;revealed=false;
    render(true);
  }
  function showHost(){
    ask('收回设备',restoreNotice,()=>{screen='host';popup=null;render(true);},'已停止共享，返回主持','保持遮屏');
  }
  async function showPublic(){
    if(screen!=='cover'||popup||!app.game||projectionRequest)return;
    // Keep the neutral curtain until the renderer is ready. Any intervening navigation,
    // loss of focus or Escape cancels this request, even if the user has returned by then.
    const request=projectionRequest={};
    if(projection.prepare)await projection.prepare();
    if(disposed||projectionRequest!==request||document.hidden)return;
    screen='public';render(true);
  }
  function header(){
    return h('header',{class:'cs-bar'},
      app.remote?app.online.codeButton():button([compass(),'气候哨兵'],()=>go('home'),'cs-name','',{aria:{label:'返回大厅'}}),
      h('nav',{class:'cs-tabs',aria:{label:'游戏栏目'}},(app.remote?tabs.slice(1):tabs).map(([id,name])=>
        button(name,()=>go(id),view===id?'is-cur':'','',{disabled:id==='grimoire'&&!app.game,aria:{current:view===id?'page':null}}))),
      box('cs-barTools',app.game?[
        app.remote?app.online.noteButton():tool('会话恢复与声音','archive',()=>inspect('storage'),saving),
        button('遮屏',conceal,'cs-danger','cover',{title:'遮屏并选择公开展示'})
      ]:app.tools()));
  }
  function overlay(){
    if(!popup)return null;
    const modal=popup;
    const dismiss=app.close;
    let content;
    if(modal.id==='zoom')content=button(card(modal.artId,true),dismiss,'cs-detailArt','',{aria:{label:'收起原卡'}});
    else if(modal.id==='confirm')content=box('cs-ask cs-confirm',txt('h2',modal.title),txt('p',modal.text),
      box('cs-row',button(modal.cancel,dismiss,'','',{allowRepeat:true}),
        button(modal.accept,()=>{popup=null;modal.yes();},'cs-gold')));
    else if(modal.id==='netRoom')content=app.online.controls();
    else if(modal.id==='netNotes')content=app.online.notes();
    else if(modal.id==='netCard')content=app.online.identity();
    else if(modal.id==='storage'&&app.remote)content=box('cs-ask cs-storage',
      txt('h2','房间设置'),hint('房间进度临时保留在服务器。原标签页仅保存座位凭证。'),
      box('cs-row cs-mediaTools',txt('span','声音与画面'),app.tools()));
    else if(modal.id==='storage')content=box('cs-ask cs-storage',
      txt('h2','会话恢复'),hint(privacyNotice),
      txt('p',saving?'本标签页正在保存。刷新后先遮屏，再由协调员手动恢复。':'默认关闭。未开启时，刷新会丢失当前局。'),
      box('cs-row',!saving?button('开启本标签页恢复',()=>ask('开启本标签页恢复',privacyNotice+(cached?'现有记录将被覆盖。':''),()=>{
        saving=true;app.error='';persist();render();
      },'开启保存','取消'),'cs-gold','archive'):null,
        cached?button('关闭并清除记录',clear,'cs-danger'):null),
      box('cs-row cs-mediaTools',txt('span','声音与画面'),app.tools()),hint('雨声仅在大厅播放。私密动作始终静音。'));
    else if(modal.id==='credits')content=box('cs-ask',txt('h2','气候哨兵'),
      txt('p','南京大学红十字会学生分会 · 韧性社区'),hint('场景采用提供的左涤江天文台雨景原图。雨声、提示音和雨丝在本机生成。'),
      hint('采用社团原版角色、铜盾与天气卡。标题字体为 Ma Shan Zheng，使用 SIL 开放字体许可证 1.1。'));
    else if(modal.id==='history')content=historyView(app);
    else if(modal.id==='previous')content=previousCall(app);
    else if(modal.id==='seat')content=seatInfo(app);
    else if(modal.id==='flip'){
      const w=WEATHER[app.game.weather.current];
      content=box('cs-reveal',explanation(w.id,app.zoom),button('进入讨论',dismiss,'cs-gold'));
    }else content=explanation(modal.id,app.zoom);
    return box('cs-shade',h('div',{class:'cs-dialog'+(modal.id==='zoom'?' cs-magnified':''),role:'dialog',aria:{modal:'true',label:modal.title||'查看详情'}},
      tool('关闭','close',dismiss),content));
  }
  // A dialog must not remount the board, discard its scroll position or restart the rain.
  // All privacy, game and navigation changes still replace the entire screen in render().
  function renderOverlay(){
    if(disposed)return;
    projectionRequest=null;
    const body=root.firstElementChild;
    if(!body||root.dataset.screen!==screen)return render();
    body.inert=Boolean(popup);
    root.querySelector(':scope > .cs-shade')?.remove();
    if(popup){
      const shade=overlay();
      root.append(shade);
      (shade.querySelector('.cs-ask .cs-row button')||shade.querySelector('button'))?.focus({preventScroll:true});
    }else{
      if(body.contains(focusReturn))focusReturn.focus({preventScroll:true});
      focusReturn=null;
    }
  }
  function syncRain(){
    const canvas=root.querySelector('.cs-rain');
    if(canvas)canvas.style.visibility=stopMotion?'hidden':'';
    if(canvas&&!paused&&!document.hidden&&!stopMotion)disposeRain??=storm(canvas);
    else if(disposeRain){disposeRain();disposeRain=null;}
    audio.scene(Boolean(canvas));
  }
  function refreshTools(){
    if(disposed)return;
    root.classList.toggle('cs-still',stopMotion);
    syncRain();
    const groups=root.querySelectorAll('.cs-lobbyTools,.cs-mediaTools'+(!app.game?',.cs-barTools':''));
    for(const group of groups){
      const index=[...group.querySelectorAll('button')].indexOf(document.activeElement);
      const tools=app.tools().filter(Boolean);
      if(group.classList.contains('cs-mediaTools'))group.replaceChildren(txt('span','声音与画面'),...tools);
      else group.replaceChildren(...tools);
      if(index>=0)tools[index]?.focus({preventScroll:true});
    }
  }
  function render(top=false){
    if(disposed)return;
    projectionRequest=null;
    const keep=app.remote&&(popup?.command==='nominate'||['netRoom','netNotes','netCard'].includes(popup?.id))&&
      root.querySelector(':scope > .cs-shade');
    const old=root.querySelector('.cs-scene,.cs-netPlayer');
    const proposal=old?.querySelector('[aria-label="提名对象"]')?.value;
    const openDetails=top?[]:[...root.querySelectorAll('.cs-scene details[open] summary')].map(node=>node.textContent);
    if(old && !old.inert)previousY=old.scrollTop;
    if(top)previousY=0;
    const focused=document.activeElement;
    const active=popup?focused:focusReturn||focused;
    const selectors='button,select,input,summary,a[href]';
    const focusKey=el=>el?.getAttribute('aria-label')||el?.textContent||'';
    const focus=root.contains(active)||focusReturn===active?focusKey(active):'';
    if(!popup)focusReturn=null;
    if(disposeRain){disposeRain();disposeRain=null;}
    root.classList.toggle('cs-still',stopMotion);

    let body;
    if(example){
      screen=example.screen;
      body=example.view();
    }else if(screen==='identity'||screen==='handoff'){
      const frame=handFrame(app.game,app.dealtSeats,screen==='identity');
      if(!frame){
        app.error='无法核对当前座位的身份，请由协调员检查对局。';
        screen='cover';conceal();return;
      }
      body=handView(frame,
        ()=>{if(!document.hidden){screen='identity';render(true);}},
        ()=>{screen='handoff';reread=false;app.dealtSeats++;render(true);persist();},showHost,reread);
    }
    else if (screen==='public')body=projection.view(projection.frame(app.game,revealed),conceal);
    else if(screen==='cover')body=cover(showPublic,showHost,app.game.winner?()=>{
      ask('公开全部身份','本局已经结束。请先征得所有玩家同意。揭晓只展示座号和最终角色，个人投票和操作记录仍然保密。',()=>{
        revealed=true;screen='public';render(true);
      },'确认揭晓','保持遮屏');
    }:null);
    else if(screen==='restore')body=box('cs-curtain',compass(),txt('h2','已遮屏'),hint('本标签页有一份恢复记录。停止共享并收回设备后再继续。'),
      button('恢复上次对局',()=>ask('恢复上次对局',restoreNotice,restore,'确认恢复','保持遮屏'),'cs-gold','restore'),
      button('清除恢复记录',clear,'cs-text'),app.error?txt('p',app.error,'cs-warn'):null);
    else if(screen==='room')body=app.online.lobby();
    else if(screen==='player')body=app.online.player();
    else if(view==='online')body=app.online.entry();
    else if(view==='home')body=splash(app);
    else {
      const table=view==='grimoire'?host(app):null;
      if(table)projection.privateDesk?.(app,table.panel);
      body=box('cs-page',header(),
        h('div',{class:'cs-scene',tabindex:'-1'},
          app.error?txt('p',app.error,'cs-warn'):null,
          message?box('cs-message',txt('span',message),tool('关闭提示','close',()=>notify(''))):null,
          view==='setup'?setup(app):table?table.panel:view==='rules'?rules():catalogue(app,view==='weather')),
        view==='setup'?setupFoot(app):table?.controls);
    }
    body.inert=Boolean(popup);
    if(keep)root.firstElementChild.replaceWith(body);
    else root.replaceChildren(body);
    root.dataset.screen=screen;
    root.classList.toggle('cs-network',!!app.remote);
    root.querySelector(':scope > .cs-netFeedback')?.remove();
    if(app.remote&&['host','player'].includes(screen)){
      root.append(h('div',{class:'cs-netFeedback',role:'status'}));feedback();
    }
    if(popup&&!keep)root.append(overlay());
    const scene=root.querySelector('.cs-scene,.cs-netPlayer');
    if(!top&&proposal){
      const choose=scene?.querySelector('[aria-label="提名对象"]');
      if(choose&&[...choose.options].some(o=>o.value===proposal))choose.value=proposal;
    }
    if(scene){
      for(const summary of scene.querySelectorAll('details summary'))if(openDetails.includes(summary.textContent))summary.parentElement.open=true;
      scene.scrollTop=previousY;
    }
    syncRain();
    if(keep)return;
    const panel=root.querySelector('.cs-dialog');
    const candidates=[...(panel||root).querySelectorAll(selectors)];
    const next=!top&&focus&&candidates.find(el=>focusKey(el)===focus&&!el.disabled);
    if(next)next.focus({preventScroll:true});
    else if(panel)(panel.querySelector('.cs-ask .cs-row button')||candidates[0])?.focus({preventScroll:true});
    else if(screen==='handoff'||screen==='identity'){
      // Keep held Enter/Space from flipping the next player's card.
      const neutral=body.querySelector('.cs-privateText span')||body;
      neutral.tabIndex=-1;neutral.focus({preventScroll:true});
    }
    else if(screen!=='host')candidates[0]?.focus({preventScroll:true});
    else if(top && scene)scene.focus({preventScroll:true});
  }
  // Losing focus can precede visibilitychange (or be the only event in split screen).
  // Cancel an open confirmation too. Returning to the tab must never complete an old action.
  const lockScreen=()=>{
    projectionRequest=null;
    paused=true;audio.pause(true);syncRain();
    if(example)example.lock();
    else if(screen==='restore'||screen==='player'||screen==='room'||(!app.game&&view==='online')){
      if(popup){popup=null;focusReturn=null;render(true);}
    }else if(popup||!['handoff','cover'].includes(screen))conceal();
  };
  const resume=()=>{
    if(disposed||document.hidden||!paused)return;
    paused=false;audio.pause(false);syncRain();
  };
  const visibility=()=>{if(document.hidden)lockScreen();else if(document.hasFocus())resume();};
  const keydown=e=>{
    if(!root.contains(e.target)&&e.target!==document.body)return;
    if(app.remote&&e.repeat&&['Enter',' '].includes(e.key)&&!e.target.matches('input'))e.preventDefault();
    if(e.key==='Escape'){
      projectionRequest=null;
      if(example){e.preventDefault();example.lock();}
      else if(popup){e.preventDefault();app.close();}
      else if(app.game && screen!=='cover')conceal();
      else if(!app.game&&screen==='host'&&view!=='home')go('home');
    }
    if(popup&&e.key==='Tab'){
      const list=[...root.querySelectorAll('.cs-dialog button:not(:disabled),.cs-dialog select,.cs-dialog input,.cs-dialog summary')];
      if(e.shiftKey && list[0]===document.activeElement){e.preventDefault();list.at(-1)?.focus();}
      else if(!e.shiftKey&&list.at(-1)===document.activeElement){e.preventDefault();list[0]?.focus();}
    }
  };
  const motionChange=()=>{stopMotion=motion.matches;refreshTools();};
  const events=[[window,'pagehide',lockScreen],[window,'blur',lockScreen],[document,'freeze',lockScreen],
    [window,'focus',resume],[window,'pageshow',visibility],[document,'resume',visibility],
    [document,'visibilitychange',visibility],[document,'keydown',keydown],
    [document,'fullscreenchange',refreshTools],[motion,'change',motionChange]];
  for(const [target,name,fn] of events)target.addEventListener(name,fn);
  element.replaceChildren(root);
  // A pending session always takes precedence over the example, even in the review entry.
  if(projection.startWithExample&&projection.example&&!cached&&!app.error)openTable();
  else render(true);
  return ()=>{
    disposed=true;app.online?.client.dispose();disposeRain?.();unlight();audio.close();
    for(const [target,name,fn] of events)target.removeEventListener(name,fn);
    root.remove();
  };
}
