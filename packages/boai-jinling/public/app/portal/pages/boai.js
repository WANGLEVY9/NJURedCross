/* global AbortController, URLSearchParams, clearTimeout, document, location, navigator, sessionStorage, setTimeout, window */
import { h } from '../../core/dom.js'
import { createGame, applyAction, BOARD, RULES } from '../../games/boai/engine.js'
import { BoaiClient } from '../../games/boai/online.js'
import { I,D,B,icon,seat,tag,avatar,place,miniature,heart,jewel,makeBoard,label,reference,num,progress,count,landmark,who } from '../../games/boai/table.js'
import { dicePair,soundKit,showRoll,route,medalRain,stepMs } from '../../games/boai/effects.js'

const TXT=(tag,content,cl='')=>h(tag,{text:content,class:cl})
const H=(s)=>TXT('h2',s)
const P=(s,cl='')=>TXT('p',s,cl)
const pair=(key,value)=>D('pair',I('',key),h('strong',null,value))
const read=(key,alt)=>{try{return JSON.parse(sessionStorage.getItem('boai3.'+key))??alt}catch{return alt}}
const write=(key,value)=>{try{if(value==null)sessionStorage.removeItem('boai3.'+key);else sessionStorage.setItem('boai3.'+key,JSON.stringify(value))}catch{}}
const pad=(val)=>String(val).padStart(2,'0')
const stopName=n=>num(n)+' '+label[n]
const money=n=>`${n>0?'+':''}${n}`
const typeTitle={
 facility:'志愿服务',event:'城市事件',start:'起点',special:'特别地点'
}
const adminNotes=[
 ['如何开局','同屏模式下，大家在同一台设备上轮流操作。联机时，各自进入同一服务的页面，用四位房间码加入。开局按双骰总点数从高到低行动，并列时自动重掷。'],
 ['怎样获胜','每人从 5 点爱心值出发。达到 30 点即成为「热血英雄」。累计获胜人数达到全体玩家的一半（向上取整）后结束。若 22 处设施都已有正式志愿者，正式服务设施最多者成为「热血守护」，本局随即结束。'],
 ['沿路前进','由博爱之家出发，按格号递增前进。正常经过或停在起点，获得 1 点。双骰点数相同时可再行动一次。双六例外，直接到前方第一个特殊格或起点，只触发落点效果。市红会和事件给的加步留到下回合，连掷和双六直达都不消耗。'],
 ['成为志愿者','首次到访无人服务的设施，支付爱心值成为见习志愿者，答对题可获返还。再次到访可转正并收获爱心值。其他人在此停留须向志愿者支付爱心值，若抢先第二次到访，可能先转正。'],
 ['辨认棋格','红色设施提供献血引导服务，标价 1 点。绿色提供造血宣传服务，蓝色提供“捐友”慰问服务，均为 2 点。棋格角标显示志愿者的座位号，星号表示已转正。点任意一格可查看全名和详情。'],
 ['答题和事件','单选题由系统判定。简答题先口头回答，再自行判断对错。三献展台由指定的玩家作答。博爱挑战可以付 1 点放弃，热血事件按抽到的卡片结算。'],
 ['爱心值和大保底','爱心值首次归零，移至江苏省红十字会领取 3 点。第二次移至南京市红十字会领取 1 点。再次归零时折算并释放正式设施，若无正式设施则退场。连续两个自己的回合爱心值没有净增长，可申请一次 2 点大保底，领取后当前回合立即结束。'],
 ['查账与落点','走格光圈跟随棋色。换人后，虚线保留刚才行棋者的颜色，标出最近落点。「行动记录」保留最近 80 个回合，按实际先后列出移动与爱心值收支，连掷并入同一回合。题号在作答后公布。'],
 ['关于题卡','题卡沿用社团提供的数字化版本，保留原有备注。两张待实物核对的题卡已暂停抽取。']
]
export function loadBoaiPage(transport){
 if(!document.querySelector('[data-boai-style]'))document.head.append(h('link',{rel:'stylesheet',href:'/styles/boai.css',data:{boaiStyle:'1'}}))
 const root=D('boai-page')
 const offline=location.protocol==='file:'
 const website=!offline&&location.pathname.startsWith('/games/boai/')
 const invitation=(new URLSearchParams(location.search).get('room')||'').trim().toUpperCase()
 const preset=!offline&&/^[A-HJ-NP-Z2-9]{4}$/.test(invitation)
 const lan=!offline&&/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(location.hostname)
 const sys=window.matchMedia('(prefers-reduced-motion: reduce)')
 let quiet=read('quiet',sys.matches),sound=read('sound',true),mode='local',name=read('nick',''),size=4,code='',chat=''
 let stepRate=read('stepRate',1)===2?2:1
 let s=null,view=null,disposed=false,overlay='',zoom=0,tile=0,player=0,back='',expanded=false,showEnd=true
 let painted=null,leaving=false
 let busy=false,travel=null,waiting=0,toastId=0,chatRead=0,legacy=[],rememberFocus=null
 const audio=soundKit(()=>sound)
 const msg=(t)=>{
   clearTimeout(toastId)
   root.querySelector('.boai-toast')?.remove()
   const el=h('div',{class:'boai-toast',text:t,role:'status'})
   root.append(el)
   toastId=setTimeout(()=>el.remove(),3100)
 }
 const whoActs=()=>s.pending?who(s,s.pending.responder||s.pending.actor):s.players[s.turn]
 const can=()=>mode==='local'||view?.myTurn
 const local=()=>mode==='local'
 const sorted=()=>s.orderResult?.map(r=>who(s,r.id))||s.players
 const save=()=>{
  if(local())write('practice',s?{s,ledger:legacy}:null)
 }
 const lock=(flag,deadline=true)=>{
   busy=flag
   clearTimeout(waiting)
   root.classList.toggle('await',flag)
   if(flag&&deadline)waiting=setTimeout(()=>{if(!disposed&&busy){lock(false);msg('暂未收到回执，请检查房间连接。')}},6000)
 }
 const close=()=>{
   if(overlay==='tile'&&back){overlay=back;back=''}else overlay=''
   render()
   if(!overlay&&rememberFocus){
    const match=[...root.querySelectorAll('button')].find(el=>(el.title||el.textContent)===rememberFocus)
    match?.focus({preventScroll:true});rememberFocus=null
   }
 }
 const open=(name,index)=>{
  if(travel||busy)return
  if(!overlay)rememberFocus=document.activeElement?.title||document.activeElement?.textContent
  back=name==='tile'&&['map','player'].includes(overlay)?overlay:''
  if(name==='map'&&overlay!=='tile'){zoom=0;expanded=false}
  if(name==='tile')tile=index
  if(name==='player')player=index
  if(name==='chat')chatRead=view?.messages?.at(-1)?.at||0
  overlay=name
  render()
 }
 const exit=async()=>{
  if(leaving)return
  travel?.abort();travel=null
  if(!local()&&client.joined){
   leaving=true;lock(true,false)
   await client.leave()
   leaving=false
   if(disposed)return
  }
  s=null;view=null;code='';chat='';legacy=[];overlay='';showEnd=true;back='';chatRead=0;lock(false)
  save();render()
 }
 const client=new BoaiClient({
   transport,
  onState:next=>{
   if(disposed||!client.joined||next.roomId!==client.session.roomId)return
   const previous=s
   const reset=!previous||view?.gameId!==next.gameId||previous.phase==='over'&&next.state?.phase!=='over'
   const same=!reset&&next.state&&previous.actionSeq===next.state.actionSeq
   view=next;mode='online'
   if(same){
     if(overlay==='chat')chatRead=view.messages.at(-1)?.at||0
     if(!travel)refreshTable()
     return
   }
   if(!next.state){s=null;lock(false);render(true);return}
   if(reset){
    legacy=[];showEnd=true;overlay='';s=null
   }
   receive(next.state)
  },
  onExpired:reason=>{if(!disposed){exit();msg(reason)}},
  onError:e=>{
   if(!e.includes('连接波动'))lock(false)
   msg(e)
  }
 })
 async function receive(next){
  lock(false)
  const prev=s
  const leg=prev?route(prev,next):null
  const prior=travel
  prior?.abort()
  travel=null
  s=next;save();overlay='';back=''
  if(prev&&leg&&!prior&&!document.hidden&&root.querySelector('.boai-board')){
   const run=new AbortController()
   travel=run
   root.classList.add('rolling')
   try{await showRoll(root,leg,audio,run,quiet,stepRate,next)}finally{
    if(travel===run){
     travel=null
     root.classList.remove('rolling')
    }
   }
   if(s!==next)return
  }
  if(disposed)return
  root.classList.remove('rolling')
  if(s.phase==='over')audio.play('win')
  else if(s.pending?.tone==='win')audio.play('right')
  else if(s.pending?.tone==='danger')audio.play('wrong')
  else if(leg&&quiet)audio.play('land')
  render()
 }
 function act(action){
  if(busy||travel||!s||!can())return
  if(local()){
    const result=applyAction(s,action)
    if(result.error)return msg(result.error)
    void receive(result.state)
  }else{
    lock(true)
    void client.action(action.type,action)
  }
 }
 function start(){
  write('nick',name.trim())
  legacy=[];overlay='';showEnd=true
  s=createGame({playerCount:size,names:Array.from({length:size},(_,i)=>i===0&&name.trim()?name.trim():'玩家'+(i+1)),orderRoll:true,seed:Date.now()%2147483647})
  save();audio.play('right');render()
 }
 async function room(join){
   if(busy||client.session)return
   if(join&&!code.trim())return msg('请先填写房间码')
   lock(true,false)
   try{
    write('nick',name.trim())
    if(join)await client.join(code.trim(),name.trim())
    else await client.create(name.trim(),size)
    if(disposed)return
    lock(false);client.connect();render()
   }catch(e){lock(false);msg(e.message)}
 }
 const field=(id,value,placeholder,limit,set)=>h('input',{type:'text',id,aria:{label:placeholder},value,placeholder,maxlength:limit,autocomplete:'off',on:{input:e=>set(e.target.value)}})
 const iconButton=(g,t,fn,cl='')=>B('tool '+cl,[icon(g),I('tool-label',t)],fn,{title:t,aria:{label:t}})
 const principal=(title,fn,ic='arrow',cl='')=>B('primary '+cl,[I('',title),ic?icon(ic):null],fn)
 function top(play=false){
   return h('header',{class:'mast'},
     play?D('brand',jewel(),TXT('strong','博爱之城'),I('edition','三献行动')):I('studio',jewel(),'南京大学红十字会'),
     play&&s?D('round',I('','第 '),h('b',null,s.round),I('',' 轮'),I('type',local()?'同屏练习':`房间 ${view.roomId} · ${view.seat+1} 号`)):null,
     D('utilities',iconButton('book','玩法',()=>open('rules')),iconButton('gear','设置',()=>open('settings')),
     play?iconButton('exit',local()?'退出本局':'离开房间',()=>open('exit'),'leave'):null))
 }
 function numPick(selected,fn,lower=3){
   return D('choices',...[3,4,5,6,7].map(n=>B('number'+(selected===n?' chosen':''),String(n),()=>fn(n),{disabled:n<lower,aria:{pressed:String(n===selected),label:n+' 人'}})))
 }
 function speedSetting(){
  const choices=[1,2].map(rate=>{
   const title=rate===1?'慢速':'快速',time=stepMs/rate/1000+' 秒/格'
   return h('label',null,
    h('input',{type:'radio',name:'boai-step-rate',value:rate,checked:rate===stepRate,
     on:{change:()=>{stepRate=rate;write('stepRate',rate)}}}),
    I('pace-option',TXT('strong',title),I('',time)))
  })
  return D('pace-row',I('pace-title',icon('speed'),'棋子速度'),
   h('div',{class:'pace-options',role:'radiogroup',aria:{label:'棋子速度'}},choices))
 }
 function setup(){
   if(!local()&&client.parked)return D('welcome reconnect',avatar(7),H('房间 '+client.session.roomId),
     P('原座位保存在当前标签页。请及时回桌，避免其他玩家等待。'),
     principal('返回牌局',()=>{client.resume();render()}),B('plain','放弃原座位',()=>open('forget')))
   if(!local()&&client.joined&&!view)return D('welcome reconnect',avatar(7),H('正在连接房间'),B('plain','返回大厅',exit))
   const form=D('tickets',
     D('switch',...['同屏练习',offline?'联机说明':'房间联机'].map((v,i)=>B((local()?0:1)===i?'on':'',v,()=>{if(busy)return;if(i&&offline){open('offline');return}mode=i?'online':'local';render()},{aria:{pressed:String((local()?0:1)===i)}}))),
     D('line',h('label',{for:'nickname'},'你的昵称'),field('nickname',name,'输入昵称（选填）',16,v=>name=v)),
     D('line',I('',local()?'玩家人数':'人数上限'),numPick(size,n=>{size=n;render()})),
     local()?principal('开始游戏',start):D('network',principal('创建房间',()=>room(false)),D('join',field('code',code,'4 位房间码',4,v=>code=v.toUpperCase()),B('plain','加入',()=>room(true)))),
     P(local()?'同一台设备，按开局掷骰顺序轮流操作。':code?'已填好房间码，确认昵称后点「加入」。':'打开房主提供的地址，输入四位房间码。','mode-tip'))
   return D('welcome',top(),D('cover',
    D('intro',D('title-line',I('flourish'),I('small-title','三 献 行 动'),I('flourish')),TXT('h1','博爱之城'),form),
    D('showcase',D('box-top',makeBoard(null,null,null,{mini:true})),D('box-figures',avatar(1),avatar(0),avatar(3)),D('box-dice',dicePair({d1:5,d2:3})))))
 }
 function lobby(){
   const arr=view.seats,host=view.seat===view.hostSeat
   return D('welcome',top(true),D('lobby',
    D('room-ticket',I('kicker','邀请同学加入'),D('room-code',I('','房间码'),TXT('strong',view.roomId),iconButton('copy','复制',async()=>{
      try{await navigator.clipboard.writeText(view.roomId);msg('房间码已复制')}catch{msg('请手动记录房间码 '+view.roomId)}
    })),P(view.playerCount===3?'3 人到齐后即可开始。':'至少 3 人即可开始，最多 '+view.playerCount+' 人。'),
    website?D('website-invite',
     B('plain','复制邀请链接',async()=>{
       const link=location.origin+'/games/boai?room='+view.roomId
       try{await navigator.clipboard.writeText(link);msg('邀请链接已复制')}
       catch{
         const input=root.querySelector('.website-invite input')
         if(input){input.hidden=false;input.focus();input.select();msg('请手动复制链接')}
       }
     }),
     h('input',{type:'text',hidden:true,readonly:true,aria:{label:'邀请链接'},value:location.origin+'/games/boai?room='+view.roomId}),
     P('好友打开链接即可填写昵称加入，房间码会自动填好。','hint')):
    lan?D('invite',h('img',{src:'/invite.svg?room='+view.roomId,alt:'使用同一局域网的手机扫码加入'}),D('',TXT('b','连接同一网络后扫码加入'),P('也可以在手机浏览器中打开下方地址，再填入房间码。'),TXT('code',location.origin))):P('仅本机模式。手机加入请从「同网开房.cmd」或 node server.mjs --choose 启动，选择局域网地址。','hint'),
    D('seats',...Array.from({length:view.playerCount},(_,i)=>{
       const p=arr[i];return D('room-seat'+(p?' filled':''),p?tag(i):I('vacant','+'),TXT('strong',p?.name||'等待加入'),I('',p?[p.isHost?'房主':'',view.seat===i?'你':'',p.connected?'':'离线'].filter(Boolean).join(' · '):''))
    })),
    host?D('line',I('','人数上限'),numPick(view.playerCount,n=>client.setPlayerCount(n),arr.length)):null,
    view.canStart?principal('开始游戏',()=>{if(!busy){lock(true);client.start(Date.now()%2147483647)}}):P(arr.some(p=>p&&!p.connected)?'有玩家离线，暂留座位 30 秒。':host?'等待更多同学加入…':'等待房主开始游戏…','footnote'))))
 }

 function playerRow(p){
   const i=p.seat, on=i===s.turn,own=!local()&&i===view.seat
   const crowned=s.winners.some(w=>w.id===p.id)
   return B('roster-row c'+i+(on?' active':'')+(p.retired?' retired':''),[
    tag(i),D('identity',D('nickname',TXT('b',p.name),own?I('you','你'):null,crowned?I('star','★'):null),
    I('position',positionText(p))),
    D('love',heart(p.love),I('counts',`正式 ${count(s,p,'formal')} · 见习 ${count(s,p,'trainee')}`))],()=>open('player',i),{title:`查看 ${i+1} 号 ${p.name} 的志愿服务`})
 }
 function positionText(p){
   if(p.retired)return '已退场'
   return !local()&&!view.seats[p.seat]?.connected?'暂时离线':`${num(p.position)} · ${label[p.position]}`
 }
 function waitingFor(p){
   return view.seats[p.seat]?.connected?'等待 '+p.name+' 操作…':'等待 '+p.name+' 回到牌桌…'
 }
 function moveText(p){
  if(s.phase==='over')return '本局结束'
  if(s.pending)return '待处理'
  if(!can())return '等待掷骰'
  if(p.skippedTurns&&!s.immediateChain)return '确认暂停'
  return s.immediateChain?'再次掷骰':'掷骰前进'
 }
 function bar(){
   const p=s.players[s.turn],finished=s.phase==='over',pending=s.pending,canRoll=!finished&&!pending&&can()
   const net=canRoll&&!s.immediateChain&&!p.retired&&!p.safetyNetUsed&&p.noGainStreak>=2
   const notice=p.skippedTurns&&!s.immediateChain?'本回合暂停':s.immediateChain?'本回合额外行动':p.extraSteps?'加走 '+p.extraSteps+' 格 · 双六保留':p.extraTurns?'本回合可额外行动':'轮到你了'
   return D('play-action c'+s.turn,
    D('now',tag(s.turn),D('now-copy',I('prompt',finished?'本局结束':pending?'正在处理':can()?notice:view.seats[p.seat]?.connected?'等待对方行动':'等待对方回桌'),D('turn-name',TXT('strong',p.name),heart(p.love))),
      B('location',[icon('pin'),I('',num(p.position)+' '+label[p.position])],()=>open('tile',p.position),{title:BOARD[p.position].name})),
    finished?principal('查看结算',()=>{showEnd=true;overlay='';render()}):B('primary roll'+(!canRoll?' disabled':''),[dicePair(s.lastRoll),I('',moveText(p))],()=>act({type:'roll'}),{disabled:!canRoll}),
    net?B('safety','申请大保底 +2（本回合结束）',()=>open('safety')):null)
 }
 function logLine(){
  const last=s.bills?.[0],dice=last?.events.findLast(e=>e.type==='roll')?.dice
  if(last&&dice)return D('receipt',dicePair(dice),D('receipt-text',TXT('b',`${last.seat+1} 号 · ${num(last.start)} → ${stopName(last.end)}`),
    I('',`爱心值 ${last.before} → ${last.after} · ${last.complete?'已结算':'进行中'}`)))
  return P(s.log.at(-1)?.text||'开局按双骰总点数排序。','first-log')
 }
 function chatTitle(){
   const unseen=view.messages.filter(m=>m.at>chatRead&&m.seat!==view.seat).length
   return unseen?'聊天 '+unseen:'聊天'
 }
 function game(){
   const playing=s.phase!=='over'
   const winners=s.winners||[]
   return D('play',top(true),D('desk',D('map-area',
    makeBoard(s,n=>open('tile',n),()=>open('map')),
    D('board-foot',I('sign',I('forward','←'),'从右下角出发，按格号前进'),I('sign tip','点棋格查看详情'))),
    D('rail',D('rail-tools',iconButton('users','玩家',()=>open('players'),'handheld'),iconButton('history','行动记录',()=>open('history')),
    !local()?iconButton('chat',chatTitle(),()=>open('chat'),'chat-tool'):null,iconButton('zoom','全图',()=>open('map'),'handheld')),
    bar(),
    D('scorecard',
     D('score-head',TXT('strong','行动顺序'),I('badges','热血英雄 ',h('b',null,progress(s)))),
     winners.length&&playing?B('winners',`${winners[0].name} 已获热血英雄 · 继续对局`,()=>open('players')):null,
     D('roster',...sorted().map(playerRow))),
    B('ledger-peek',[D('latest',I('','最近行动'),icon('next')),logLine()],()=>open('history')))))
 }
 function modal(cl,title,body,canClose=true,eyebrow=''){
  const c=canClose?iconButton('close','关闭',close,'x'):null
  const el=h('section',{class:'sheet boai-modal '+cl,role:'dialog',aria:{modal:'true',label:title},tabindex:-1},
    D('sheet-header',D('',eyebrow?I('kicker',eyebrow):null,H(title)),c),body)
  return h('div',{class:'veil '+cl.split(' ')[0]+'-veil',on:{click:e=>{if(canClose&&e.target===e.currentTarget)close()}}},el)
 }
 function pendingBox(){
   const q=s.pending,p=whoActs(),own=can()
   const answer=q.kind==='quiz',pay=q.purpose?.type==='facilityRefund',info=q.kind==='info'
   const title=q.title==='回答未通过'?'本题未答对':q.title
   const options=[
    ...(q.options||[]).map((o,i)=>B('boai-option'+(o.id==='pay'?' secondary':''),[I('letter',answer&&q.questionKind==='single'?String.fromCharCode(65+i):i+1),I('',answer&&q.questionKind==='single'?o.label.replace(/^[A-GＡ-Ｇ][.．、:：)）]\s*/u,''):o.label)],()=>act({type:answer?'answer':'choose',optionId:o.id}),{disabled:!own})),
    ...(q.candidates||[]).map(t=>B('boai-option',[place(t),I('',BOARD[t].name)],()=>act({type:'promote',tile:t}),{disabled:!own})),
    ...(q.kind==='target'?s.players.filter(o=>!o.retired&&o.id!==q.actor).map(o=>B('boai-option',[tag(o.seat),I('',o.name)],()=>act({type:'target',target:o.seat}),{disabled:!own})):[]),
   ]
   const roll=s.lastRoll
   const bill=s.bills?.[0]
   const entries=bill?.events||[]
   const leg=entries.slice(Math.max(0,entries.findLastIndex(e=>e.type==='roll')))
   const evidence=roll&&leg.find(e=>e.type==='event')?.card
   const active=s.players[s.turn],pos=active.position
   const text=info&&title==='爱心值归零'?(p.retired?'已无正式服务设施，本局退场。':p.zeroCount<3?'已前往'+BOARD[p.position].name+'，当前爱心值 '+p.love+' 点。':'正式服务设施已折算并释放，当前爱心值 '+p.love+' 点。'):info&&title==='回合结算'&&bill?`${active.name} 停在${BOARD[pos].name}。`:q.body
   const receipt=info?leg.filter(e=>e.delta).map(e=>D('movement',seat(e.seat),
    TXT('b',e.reason),I('',`${e.before} → ${e.after}`),I(e.delta>0?'up':'down',money(e.delta)))):[]
   const path=leg.filter(e=>e.type==='move'&&e.seat===active.seat)
   const notes=info&&title==='回合结算'?leg.filter(e=>e.type==='status').map(e=>P(e.reason,'sub-log')):[]
   const fee=pay?`已付 ${q.purpose.amount} 点 · 答对返还`:stopName(pos)
   const proof=D('respondent',tag(p.seat),D('answerer',h('b',{title:p.name},p.name),I('',fee)),
    I('balance-caption','余额',heart(p.love)),roll?D('roll-proof',dicePair(roll),TXT('b',roll.total+' 点')):null)
   const body=(text||'').replace(/^\s*\d+[.．、]\s*(?=[\u3400-\u9fff])/u,'')
   const reveal=info?body.match(/^([\s\S]+?)\n参考答案：([\s\S]+?)(?:\n解析：([\s\S]+?))?(?:\n备注：([\s\S]+))?$/):null
   const content=reveal?D('solution',P(reveal[1],'recap'),D('solution-answer',TXT('strong','参考答案'),P(reveal[2])),
     reveal[3]?P(reveal[3],'explain'):null,reveal[4]?P('原卡备注　'+reveal[4],'note'):null):P(body,'question-body')
   return modal('question '+(info?'feedback ':'')+(q.tone||''),title,[proof,D('sheet-content',
     path.length>1?P('行进路线　'+[num(path[0].from),...path.map(m=>stopName(m.to))].join(' → '),'travel-path'):null,
     roll?.doubles?I('double',roll.total===12?'六六大顺 · 直达前方特殊格':'双点 · 结算后可再行动一次'):null,
     evidence?D('event-strip',place(8),D('',TXT('strong','热血事件 · '+evidence.name),P(evidence.text))):null,
     content,...notes,
     receipt.length?D('account',...receipt):null,
     answer?P(q.questionKind==='single'?'选择一项，提交后揭晓答案。':'请先口头回答，再自行判断。提交后显示参考答案。','hint'):null,
     q.note?P('原卡备注　'+q.note,'note'):null,
     D('answers',...options),
     own&&info?principal('继续',()=>act({type:'continue'}),'arrow'):null,
     !own?P(waitingFor(p),'waiting'):null,
     D('question-links',B('text-btn','查看行动记录',()=>open('history')),!local()?B('text-btn','聊天',()=>open('chat')):null,B('text-btn','退出',()=>open('exit'))))],
     false,answer?'三献问答':info?(reveal?'三献问答':'回合记录'):'请作选择')
 }
 function over(){
   const victors=s.winners||[]
   return modal('prizes','本局结束',D('sheet-content',
    !quiet?medalRain():null,
    D('champions',...victors.map(w=>D('winner',tag(who(s,w.id).seat),TXT('strong',w.name),I('',w.type)))),
    P(s.winReason||'本局已完成结算。','muted'),
    local()?principal('再来一局',start):D('rematch',rematchControl()),
    B('plain','查看棋盘与记录',()=>{showEnd=false;render()}),B('text-btn','返回大厅',exit)),false,`第 ${s.round} 轮 · 三献行动`)
 }
 function tileSheet(){
   const t=BOARD[tile],f=s.facilities[tile],owner=f?.owner&&who(s,f.owner),here=s.players.filter(p=>!p.retired&&p.position===tile)
   return modal('location-sheet',t.name,D('sheet-content',
     D('tile-show',miniature(tile),D('tile-description',TXT('strong',t.group||({0:'出发与补给',11:'市级救济',16:'省级救济',18:'伙伴问答',29:'转正机会',32:'志愿服务培训'}[tile])||(t.deck==='event'?'抽取事件卡':'选择是否挑战')),t.service?I('',t.service):null,
     t.cost?D('price',I('','服务费用'),heart(t.cost)):null,reference[tile]?P(reference[tile],'prototype'):null)),
     P(landmark(t,f,local()?s.players[s.turn]:s.players[view.seat]),'question-body'),
     f?pair('设施状态',owner?`${owner.seat+1} 号 ${owner.name} · ${f.level==='formal'?'正式':'见习'}`:'暂无志愿者'):null,
     D('present',TXT('b',`同格玩家（${here.length}）`),...here.map(p=>D('person',tag(p.seat),TXT('b',p.name),heart(p.love)))),
     D('stepper',B('plain','上一格',()=>{tile=(tile+35)%36;render()}),B('plain','下一格',()=>{tile=(tile+1)%36;render()}))),
     true,`第 ${num(tile)} 格 · ${typeTitle[t.kind]}`)
 }
 function playerSheet(){
   const p=s.players[player],result=s.orderResult?.find(o=>o.id===p.id)
   const titles=s.winners.filter(w=>w.id===p.id).map(w=>w.type).concat(p.title||[]).filter(Boolean)
   return modal('details',p.name,D('sheet-content',D('profile',tag(player),D('',TXT('b',p.retired?'已退场':titles.join(' · ')||'志愿者'),P(BOARD[p.position].name)),heart(p.love)),
   pair('开局点数',result?.total??'—'),pair('热血事件',p.eventCount+' 次'),pair('大保底',p.safetyNetUsed?'已领取':p.noGainStreak>=2?'可在自己回合申请':'未领取'),
   ...['formal','trainee'].map(k=>D('assignments',TXT('strong',(k==='formal'?'正式':'见习')+' · '+count(s,p,k)),
   ...BOARD.filter(t=>s.facilities[t.index]?.owner===p.id&&s.facilities[t.index].level===k).map(t=>B('assignment',[place(t.index),I('',num(t.index)+' '+t.name),icon('next')],()=>open('tile',t.index)))))),
   true,`${player+1} 号位`)
 }

 function billEntry(e,owner){
   let key,detail,value
   const other=e.seat===owner?'':(e.seat+1)+' 号 · '
   switch(e.type){
    case 'roll':{
     const {d1,d2,total}=e.dice
     key=e.chained?'连掷':'掷骰'
     detail=`${d1} + ${d2} = ${total} 点`+(e.extraSteps?' · 加 '+e.extraSteps+' 格':'')
     break
    }
    case 'move':
     key=e.jump?'转移':'落点'
     detail=other+(e.jump?e.reason:'前进 '+e.steps+' 格')+' · '+num(e.from)+' → '+stopName(e.to)
     break
    case 'event':key='事件';detail=e.card.name;break
    case 'question':
     key='答题';detail=other+e.questionId+' · '+(e.correct?'答对':'未答对');break
    case 'charge':
    case 'reward':
     key=e.type==='charge'?'费用':e.reason==='答对返还'?'奖励':'入账'
     detail=other+e.reason
     value=I(e.delta>0?'up':'down',money(e.delta),I('running-balance','余 '+e.after))
     break
    default:key='行动';detail=other+e.reason
   }
   return h('div',{class:'bill-entry',data:{type:e.type,eventId:e.id},title:'事件 '+e.id},
    I('entry-key',key),I('entry-detail',detail),value)
 }
 function billRow(r,i){
   const p=s.players[r.seat]
   const stops=[r.start,...r.events.filter(e=>e.type==='move'&&e.seat===r.seat).map(e=>e.to)]
   const pending=!r.complete&&s.pending?.kind==='quiz'
   return h('details',{class:'bill',open:i===0,data:{bill:r.id}},h('summary',null,
     D('bill-head',seat(r.seat),TXT('b',p.name),I('','第 '+r.round+' 轮'),I('delta',`${r.before} → ${r.after} ♥`)),
     D('bill-way',I('',r.complete?'已结算':'进行中'),I('',stops.map(num).join(' → ')),I('',label[r.end]),icon('next'))),
     D('bill-lines',
      D('bill-origin',I('','起点　'+stopName(r.start)),I('','起始 '+r.before)),
      ...r.events.map(e=>billEntry(e,r.seat)),
      pending?P('待作答 · 提交后显示题号','hint'):null,
      D('bill-balance',TXT('b',r.complete?'最终余额':'当前余额'),I('','净变化 '+money(r.after-r.before)),heart(r.after))))
 }
 function history(){
   const rows=(s.bills||[]).map(billRow)
   // 兼容更新前浏览器保留的同屏记录，不从旧日志反推金额。
   const old=legacy.map(r=>h('details',{class:'bill'},h('summary',null,
    (r.seat+1)+' 号 · 第 '+r.round+' 轮 · 旧版记录'),D('bill-lines',...r.lines.map(l=>P(l.text)))))
   return modal('history','行动记录',D('sheet-content',
    ...rows,...old,h('details',{open:!rows.length&&!old.length,class:'all-logs'},h('summary',null,'本局记录 · 最近 '+s.log.length+' 条'),
     ...s.log.slice().reverse().map(l=>D('logline',I('',l.round+' 轮'),P(l.text))))),true,'回合账单 · 爱心值与行进路线')
 }
 function rematchControl(){
   if(view.canRematch)return principal('再来一局',()=>{if(!busy){lock(true);client.rematch(Date.now()%2147483647)}})
   return P(view.seats.some(p=>!p.connected)?'有玩家离线。可等大家回桌，或返回大厅另开一局。':'等待房主开启下一局。')
 }
 function chatLines(){
   return view.messages.length?view.messages.map(m=>D('chat-line',seat(m.seat),D('',TXT('strong',m.name),P(m.text)))):[P('向同桌的伙伴打个招呼吧。','hint')]
 }
 // 聊天、在线状态和房主变化不重建地图、答题选项或正在使用中文输入法的输入框。
 function refreshChatTitle(){
   const button=root.querySelector('.chat-tool')
   if(button){
     const text=chatTitle()
     button.title=text;button.setAttribute('aria-label',text)
     button.querySelector('.tool-label').textContent=text
   }
 }
 function refreshTable(){
   refreshChatTitle()
   const feed=root.querySelector('.talk-feed')
   if(feed){
     const bottom=feed.scrollTop+feed.clientHeight>=feed.scrollHeight-12
     feed.replaceChildren(...chatLines())
     if(bottom)feed.scrollTop=feed.scrollHeight
   }
   for(const p of s.players){
     for(const el of root.querySelectorAll('.roster-row.c'+p.seat+' .position'))el.textContent=positionText(p)
   }
   const prompt=root.querySelector('.play-action .prompt')
   if(prompt&&!can()&&!s.pending&&s.phase!=='over')prompt.textContent=view.seats[s.turn]?.connected?'等待对方行动':'等待对方回桌'
   const wait=root.querySelector('.question .waiting')
   if(wait)wait.textContent=waitingFor(whoActs())
   root.querySelector('.rematch')?.replaceChildren(rematchControl())
 }
 function chatBox(){
   const send=()=>{
    if(!chat.trim())return
    const input=root.querySelector('#chatline')
    client.sendChat(chat.trim());chat=''
    if(input){input.value='';input.focus({preventScroll:true})}
   }
   return modal('talk','房间聊天',D('sheet-content',
    D('talk-feed',...chatLines()),
    h('form',{class:'talk-form',on:{submit:e=>{e.preventDefault();send()}}},field('chatline',chat,'说点什么…',120,v=>chat=v),h('button',{type:'submit',class:'plain'},'发送'))))
 }
 function overlayBox(){
  switch(overlay){
   case 'offline':return modal('instructions','如何联机',D('sheet-content',
    P('当前打开的是同屏版。3 至 7 人可直接在这台设备上轮流游玩。'),
    P('如需用各自的手机，请在电脑上解压完整试玩包，双击「同网开房.cmd」并选择与手机相连的局域网。开发版可在游戏目录运行 node server.mjs --choose。'),
    P('房主选择「房间联机」并创建房间。其他玩家扫码或访问同一地址，输入四位房间码加入。游玩期间请保留电脑上的服务窗口。'),
    principal('知道了',close)))
   case 'players':return modal('seating','行动顺序',D('sheet-content',P('按开局双骰总点数从高到低排列。点玩家查看服务记录。','hint'),D('roster',...sorted().map(playerRow))),true,`热血英雄 ${progress(s)}`)
   case 'tile':return tileSheet()
   case 'player':return playerSheet()
   case 'chat':return chatBox()
   case 'history':return history()
   case 'map':return modal('big-map','城市全图',D('map-content',
    D('magnify',...['适合屏幕','放大','细看'].map((t,j)=>B(zoom===j?'on':'',t,()=>{zoom=j;render()}))),
    D('pan',D('map-scale z'+zoom,makeBoard(s,n=>open('tile',n),null,{detail:zoom>0}))),
    P(zoom?'拖动查看四周，点棋格查看原名和费用。':'点棋格查看地点详情。','hint')))
   case 'rules':return modal('rules','玩法说明',D('sheet-content',...adminNotes.map(([k,v])=>D('rule',TXT('strong',k),P(v)))),true,'博爱之城 · 三献行动')
   case 'settings':return modal('preferences','设置',D('sheet-content',
    speedSetting(),
    B('toggle',[I('',icon(sound?'sound':'mute'),'游戏音效'),I('check'+(sound?' yes':''),sound?'开':'关')],()=>{sound=!sound;write('sound',sound);audio.unlock();audio.play('right');render()},{role:'switch',aria:{checked:String(sound)}}),
    B('toggle',[I('',icon('dice'),'减少动态效果'),I('check'+(quiet?' yes':''),quiet?'开':'关')],()=>{quiet=!quiet;write('quiet',quiet);render()},{role:'switch',aria:{checked:String(quiet)}}),
    P(quiet?'棋子直接落位，保留高亮和座位号。关闭后按所选速度走格。':'开启后直接显示骰点和落点，保留棋格高亮和座位号。','hint'),
    document.fullscreenEnabled?B('plain',[icon('zoom'),document.fullscreenElement?'退出全屏':'进入全屏'],async()=>{try{document.fullscreenElement?await document.exitFullscreen():await document.documentElement.requestFullscreen();render()}catch{msg('当前设备不支持全屏')}}):null))
   case 'forget':return modal('confirmation','放弃原座位？',D('sheet-content',P('放弃后不能回到原来的牌局，其他玩家可能需要重新开房。'),B('plain','保留座位',close),B('text-btn danger','确认放弃',()=>{client.forget();overlay='';render()})))
   case 'exit':return modal('confirmation',local()?'退出本局？':'离开房间？',D('sheet-content',P(local()?'退出会结束这局同屏练习。':view?.phase==='playing'?'本局会保留原座位。请在当前标签页点击「返回牌局」继续。':'离开后将释放本次座位。'),B('plain','留下',close),B('text-btn danger',local()?'确认退出':'确认离开',exit)))
   case 'safety':return modal('confirmation','申请大保底',D('sheet-content',P('获得 2 点爱心值。领取后当前回合立即结束，本局不能再次申请。'),principal('领取并结束回合',()=>act({type:'safetyNet'})),B('plain','暂不领取',close)))
   default:return null
  }
 }
 function render(silent=false){
   if(disposed||travel)return
   const active=document.activeElement,focusId=active?.id,caret=active?.selectionStart
   const currentButton=active?.closest('button')
   const oldContent=root.querySelector('.sheet-content')?.scrollTop
   const previous=root.querySelector('.pan')
   if(previous&&overlay==='tile'){expanded=[previous.scrollLeft,previous.scrollTop]}
   const existing=s&&s===painted&&root.querySelector('.play')
   const main=existing||(s?game():!local()&&view?lobby():setup())
   const dialog=overlay?overlayBox():s?.phase==='over'?showEnd?over():null:s?.pending?pendingBox():null
   root.classList.toggle('quiet',quiet)
   root.classList.toggle('playing',Boolean(s))
   root.classList.toggle('many',Boolean(s?.players.length>5))
   root.classList.toggle('no-intro',silent||!!s&&!!root.querySelector('.play')||!s&&!!root.querySelector('.welcome'))
   root.dataset.count=s?.players.length||0
   painted=s
   if(existing)root.querySelector('.veil')?.remove()
   else root.replaceChildren(main)
   main.inert=Boolean(dialog)
   if(existing&&!local())refreshChatTitle()
   if(dialog){
    root.append(dialog)
    const box=dialog.querySelector('.sheet')
    box.focus({preventScroll:true})
    const feed=box.querySelector('.talk-feed')
    if(feed)feed.scrollTop=feed.scrollHeight
    if(overlay==='map'){
      const pan=box.querySelector('.pan')
      const here=pan.querySelector('.is-current')
      let drag,prevent=false
      pan.addEventListener('pointerdown',e=>{
       if(e.pointerType==='touch'||e.button!==0||!zoom)return
       prevent=false;drag={x:e.clientX,y:e.clientY,l:pan.scrollLeft,t:pan.scrollTop,id:e.pointerId}
      })
      pan.addEventListener('pointermove',e=>{
       if(!drag||drag.id!==e.pointerId)return
       if(!e.buttons){drag=null;return}
       const dx=e.clientX-drag.x,dy=e.clientY-drag.y
       if(!prevent&&Math.hypot(dx,dy)<6)return
       if(!prevent){pan.setPointerCapture(drag.id);pan.classList.add('dragging');prevent=true}
       pan.scrollLeft=drag.l-dx;pan.scrollTop=drag.t-dy
      })
      const endDrag=()=>{drag=null;pan.classList.remove('dragging')}
      pan.addEventListener('pointerup',endDrag)
      pan.addEventListener('pointercancel',endDrag)
      pan.addEventListener('click',e=>{if(prevent){e.stopPropagation();prevent=false}},true)
      if(expanded){pan.scrollLeft=expanded[0];pan.scrollTop=expanded[1];expanded=false}
      else if(zoom&&here){
        pan.scrollLeft=here.getBoundingClientRect().left-pan.getBoundingClientRect().left-pan.clientWidth/2
        pan.scrollTop=here.getBoundingClientRect().top-pan.getBoundingClientRect().top-pan.clientHeight/2
      }
    }
    if(silent&&oldContent)box.querySelector('.sheet-content')?.scrollTo(0,oldContent)
   }
   if(silent&&focusId){
     const next=document.getElementById(focusId)
     if(next){next.focus({preventScroll:true});if(Number.isFinite(caret))next.setSelectionRange(caret,caret)}
   }else if(silent&&currentButton){
     const fresh=[...root.querySelectorAll('button')].find(b=>b.title===currentButton.title&&b.textContent===currentButton.textContent)
     fresh?.focus({preventScroll:true})
   }
 }
 const key=e=>{
  if(e.key==='Escape'&&travel){travel.abort();return}
  if(e.key==='Escape'&&overlay){e.preventDefault();close();return}
  if(e.key==='Enter'&&!e.isComposing&&e.target.id==='code'){e.preventDefault();room(true);return}
  const box=root.querySelector('.boai-modal')
  if(e.key!=='Tab'||!box)return
  const controls=[...box.querySelectorAll('button:not([disabled]),input,summary,[tabindex="0"]')].filter(n=>n.getClientRects().length)
  const first=controls[0],last=controls.at(-1)
  if(e.shiftKey&&(document.activeElement===first||document.activeElement===box)){e.preventDefault();last?.focus()}
  if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
 }
 root.addEventListener('keydown',key)
 root.addEventListener('pointerdown',audio.unlock)
 root.addEventListener('click',e=>{if(e.target.closest('button')&&!e.target.closest('.roll')){audio.unlock();audio.play('tap')}},true)
 const onHide=()=>{if(document.hidden)travel?.abort()}
 document.addEventListener('visibilitychange',onHide)
 if(client.joined){mode='online';client.connect()}
 else if(preset){mode='online';code=invitation}
 else{
   const cache=read('practice',null)
   if(cache?.s&&Array.isArray(cache.s.players)&&cache.s.players.length>=3&&cache.s.players.length<=7){
    s=cache.s;size=s.playerCount;legacy=cache.ledger||[]
   }
 }
 render()
 return {node:root,title:'博爱之城 · 三献行动',dispose(){disposed=true;travel?.abort();clearTimeout(waiting);clearTimeout(toastId);client.close();audio.close();document.removeEventListener('visibilitychange',onHide)}}
}
export default loadBoaiPage
