import {h} from '../../core/dom.js';
import {box,txt,button,select,panel,row,card,hint} from './library.js';
import {WEATHER} from './data.js';
import {nightActor,flipWeather,threshold,activeVotes,countVotes,ballotSummary,ballotOpen,canRunoff,startRunoff,resolveVote,
  setVotes,finishDay,nominate,declareEvacuate,claimPreach,claimSupport,setPartner} from './engine.js';
import {hostGuide} from './session.js';

function onlineVotes(app,candidates,names){
  const ballot=app.remote.state.ballot;
  const confirm=()=>{
    // Other votes can arrive while the dialog is open. The server checks this
    // exact count before turning outstanding seats into abstentions.
    const {received,total}=app.remote.state.ballot;
    const missing=total-received;
    app.ask('核对选票','已封票 '+received+' / '+total+' 人。'+
      (missing?'还有 '+missing+' 人未提交，继续将按弃权处理。':'全部到齐。')+'结算后无法修改。',
      ()=>app.send({type:'resolve',received,acceptMissing:missing>0},{top:true}),'提交并结算','继续等待');
  };
  const cancel=()=>app.ask('撤回本轮表决','已有选票将被清空，重新开启后需再次投票。',()=>app.send({type:'cancelVote'}),'撤回表决','继续等待');
  return panel(app.game.dayState.voteRound===1?'首轮表决':'复表决',
    row(candidates.map(id=>txt('span',names(id),'cs-token'))),
    ballot?box('cs-netVote',
      txt('b','已封票 '+ballot.received+'/'+ballot.total+' · 门槛 '+ballot.need+' 票','cs-onlineTotal'),
      hint('每位在场玩家用自己的设备提交选票，协调员只能看到封票人数与结算结果。'),
      row(button('核对并结算',confirm,'cs-gold cs-onlineResolve','check',{disabled:!ballot.received}),
        button('撤回本轮表决',cancel,'cs-text'))):
      button('开启玩家表决',()=>app.send({type:'openVote'}),'cs-gold','check'));
}

export function dayPanel(app){
  const {game:g,draft:d,transition:act}=app;
  const w=WEATHER[g.weather.current],ds=g.dayState;
  const names=id=>g.players.find(p=>p.id===id)?.name;
  const people=g.players.filter(p=>!p.left);
  const candidates=app.candidateIds();
  const logistics=nightActor(g,'logistics');
  const vagrant=people.find(p=>p.role==='vagrant');
  const voters=ds.result?.round===ds.voteRound?null:people;
  const open=ballotOpen(g);
  const need=voters?threshold(g):ds.result.need;
  const choose=(field,title,filter=()=>true)=>select(title,people.filter(filter).map(p=>[p.id,p.name]),d[field],
    value=>app.setDraft({[field]:value,...(field==='nomFrom'?{nomTo:null}:{})}),title);
  const finish=()=>{
    const warnings=[];
    if(canRunoff(g))warnings.push('首轮无人处决，仍可进行复表决。');
    if(open&&candidates.length)warnings.push('尚未结算本轮选票。继续将清除草稿。');
    if(!ds.noNominate&&!ds.nominations.length)warnings.push('本日没有提名。');
    if(g.night.preachReady&&!ds.preachFired&&ds.voteRound===1)warnings.push('宣讲已预告，尚未发动。');
    if(w.type==='extreme')warnings.push(ds.supportGranted?'后勤支援已抵消天气扣减。':'极端天气将扣减 1 点韧性。');
    if(g.players.some(p=>p.ambassadorLoss))warnings.push('本日大使离队将额外扣减 2 点韧性。');
    warnings.push('当前韧性 '+g.resilience+' / 4。确认后结算并结束白天。');
    app.ask('结束白天',warnings.join('\n'),()=>act(finishDay,{command:{type:'finish'},cue:true,top:true}),'确认结算');
  };
  const head=box('cs-dayHead',txt('span','第 '+g.day+' 天'),txt('b',w?(ds.noNominate?'寒潮次日 · 暂停表决':'第 '+ds.voteRound+' 轮 · 门槛 '+need+' 票'):'天气待揭示'));
  if(!w)return box('cs-callPanel',head,txt('h2','天亮了'),hint(g.log.filter(l=>l.kind==='dawn').at(-1)?.text||'所有人睁眼，开始第一天。'),
    g.log.some(l=>l.kind==='intel'&&l.day===g.day)?txt('p','仅协调员可见 · '+g.intel4,'cs-tip'):null,
    ds.noNominate?txt('p','寒潮次日，今日不得提名或表决。','cs-warn'):null,
    button('翻天气',()=>act(flipWeather,{command:{type:'weather'},weather:true,cue:true,lock:true}),'cs-gold','storm'));
  const voting=!!app.remote?.state.ballot;
  const showPick=!voting&&open&&ds.voteRound===1;
  const committed=ds.result?.round===ds.voteRound;
  const tally=committed?ds.result.tally:countVotes(g,d.voteDraft);
  const nominees=ds.nominations.map(n=>n.from);
  const voted=activeVotes(g,d.voteDraft);
  const votedCount=Object.keys(voted).length;
  const valid=Object.values(tally).reduce((sum,n)=>sum+n,0);
  const submit=()=>{
    if(!open||!candidates.length||votedCount>people.length)return;
    const abstain=people.length-votedCount;
    const data=Object.fromEntries(people.map(p=>[p.id,voted[p.id]||'abstain']));
    app.ask('核对选票',ballotSummary(g,voted)+'\n计入候选人得票共 '+valid+' 票。'+(abstain?'另有 '+abstain+' 人未录，确认后按弃权处理。':'')+'\n票数门槛为 '+need+' 票，提交后本轮锁定。',
      ()=>act(s=>resolveVote(setVotes(s,data)),{lock:true,top:true}),'提交并结算');
  };
  const voterRows=app.remote?[]:people.map(p=>h('label',null,p.name,select(p.name+'投票',[['abstain','弃权'],...candidates.map(id=>[id,names(id)])],voted[p.id],
    value=>{
      if(value)d.voteDraft[p.id]=value;else delete d.voteDraft[p.id];
      app.persist();app.render();
    },'待录入')));
  const verdict=ds.result;
  return box('cs-day',
    panel('',head,
      box('cs-forecast',button(card(w.id),()=>app.inspect(w.id),'cs-forecastBtn','',{aria:{label:'放大天气卡'}}),
        box('',txt('h3',w.name),txt('p',w.effect),w.id==='flood'?hint('山洪日两轮门槛均为在场人数一半向上取整再减一，最低 2 票。'):null)),
      txt('p',app.remote&&open?(voting?'请等待各座位封票后结算。':'玩家可自行提名，协调员也可代为登记。'):hostGuide(g,d.voteDraft,candidates),'cs-tip'),
      ds.noNominate?txt('p','今日只讨论，不提名、不表决。','cs-warn'):null,
      !voting&&ds.voteRound===1&&!committed?row(
        g.night.preachReady?button(ds.preacherId?'已发动宣讲':'宣讲发动',()=>act(claimPreach,{command:{type:'preach'},message:'已登记宣讲。'}),'','',{disabled:Boolean(ds.preacherId)}):null,
        (logistics||ds.supportGranted)?button(ds.supportGranted?'支援生效':logistics?.uses.support?'支援已用尽':'后勤支援',()=>act(claimSupport,{command:{type:'support'},message:w.type==='extreme'?'支援已生效。':'今天不是极端日，不消耗支援次数。'}),'','',{disabled:Boolean(ds.supportAsked||logistics?.uses.support||logistics?.poisoned||logistics?.marked)}):null
      ):null,
      showPick?h('details',{class:'cs-actions',open:Boolean(d.evacTarget||vagrant||ds.evacuate||d.partnerTarget)},h('summary',null,'疏散宣称与结对'),
        ds.evacuate?hint(names(ds.evacuate)+' 已受疏散保护。'):!ds.nominations.length?row(choose('evacTarget','疏散对象'),
          button('登记疏散',()=>act(s=>declareEvacuate(s,d.evacTarget),{command:{type:'evacuate',targetId:d.evacTarget}}),'','',{disabled:!d.evacTarget})):hint('提名已开始，不能再登记疏散。'),
        vagrant&&(vagrant.poisoned||vagrant.marked)?hint('流浪汉（结对员）能力失效，今天暂停结对限制。'):vagrant?vagrant.claims.partner?hint('流浪汉（结对员）与'+names(vagrant.claims.partner)+'结对。'):row(
          choose('partnerTarget','结对对象',p=>p.id!==vagrant.id),
          button('登记结对',()=>act(s=>setPartner(s,vagrant.id,d.partnerTarget),{command:{type:'partner',actorId:vagrant.id,targetId:d.partnerTarget}}),'','',{disabled:!d.partnerTarget})):null):null),
    showPick?panel('提名',row(choose('nomFrom','提名者',p=>!nominees.includes(p.id)),
      choose('nomTo','被提名者',p=>p.id!==d.nomFrom&&p.id!==ds.evacuate),
      button('提交提名',()=>act(s=>nominate(s,d.nomFrom,d.nomTo),{command:{type:'nominate',from:d.nomFrom,targetId:d.nomTo},clear:{nomFrom:null,nomTo:null}}),'cs-glass','',{disabled:!d.nomFrom||!d.nomTo,allowRepeat:true})),
      ds.nominations.length?hint(ds.nominations.map(n=>names(n.from)+' → '+names(n.to)).join('　')):hint('每人每天最多提名一次，不能提名自己。')):null,
    open&&candidates.length?app.remote?onlineVotes(app,candidates,names):panel(ds.voteRound===1?'首轮表决':'复表决',
      box('cs-meter',txt('b','已录 '+votedCount+'/'+people.length),txt('b','待录 '+(people.length-votedCount)),txt('span','门槛 '+need+' 票')),
      row(candidates.map(id=>txt('span',names(id)+'　'+(tally[id]||0)+' 票','cs-token'))),
      box('cs-ballots',voterRows),hint('已标弃权 '+Object.values(voted).filter(v=>v==='abstain').length+' 人。每人只能选一项，同一席位修改时覆盖旧票。'),
      button('核对并结算',submit,'cs-gold','check',{disabled:votedCount===0})):null,
    verdict?panel('第 '+verdict.round+' 轮结果',
      txt('p','门槛 '+verdict.need+' 票，最高 '+verdict.top+' 票。'+(verdict.executed?names(verdict.executed)+'离队。':verdict.tied.length>1?'最高票并列，无人离队。':'无人达到门槛。')),
      hint(Object.entries(verdict.tally).map(([id,v])=>names(id)+' '+v+' 票').join('　')),
      canRunoff(g)?[
        hint('可复表决　'+Object.keys(verdict.tally).filter(id=>verdict.tally[id]>=verdict.topVotes[1].votes).map(names).join('、')),
        button('进入复表决',()=>act(startRunoff,{command:{type:'runoff'},top:true}),'cs-gold')]:null):null,
    // On short screens this can occupy the same spot as “进入讨论”. Only open the check dialog.
    button('结束白天',finish,'cs-glass','moon',{allowRepeat:true,disabled:voting}));
}
