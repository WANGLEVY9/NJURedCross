import { $,fmt,icon,asset,gem,store,setupIcons,cloths,useCloth,localFile,campusSite,portraitFile,reduceMotion } from './common.js';
import { react,cast,exhibit,wardrobe,sceneHeading,landscape,pose,poseGrid,perform } from './campus.js';
import { validPose,poses } from './poses.js';
import { Opening } from './opening.js';
import { applyOpening,makeOpening } from './dice.js';
import { Table } from './table.js';
import { Sound,tracks } from './sound.js';
import { bindPush } from './press-talk.js';
import { UnoVoice } from './voice.js';
import { startSolo,randomSeed } from './practice.js';
import { command,aiAction,projectLocal,tableChange,caption,profiles } from './gameplay.js';
import { nextRound,describeCard,COLOR_LABELS,challengeCost } from '../../../../../shared/src/uno.js';
import { toast } from './common.js';
import { revealFirstHand } from './first-hand.js';
const app = $('app');
app.hidden = false;
setupIcons();
$('clubEmblem').setAttribute('href',asset('njurc.webp'));
useCloth();
const table=new Table();
const sheet=$('sheet'),panel=$('panel');
let solo=null,view=null,room=null,page='',pendingCard=null,inFlight=false,joining=false,freezeOrigin=null;
let botTimer=0,endTimer=0,passive=false,unread='',speakWaiting=false;
const homeOptions={count:4,starter:'roll',level:'normal',win:'first',profile:'legacy',...(store('options')||{})};
const voiceReturn=campusSite && window.top===window && new URLSearchParams(location.search).get('voice')==='1';
const roomQuery=localFile?'':(new URLSearchParams(location.search).get('room')||'').trim().slice(0,4).toUpperCase();
const embedded=campusSite&&!localFile&&window.top!==window;
let home=null,firstScene=null;
const atHome=()=>home&&!home.hidden;
const sound=new Sound(audioUi);
const opening=new Opening(sound);
const starters={roll:'掷骰定先手',fixed:'首位玩家先出'};
const voice=new UnoVoice({
 sendSignal:signal=>{if(room)void room.send('rtc',{signal}).catch(()=>{if(voice.active)voice.setStatus('连麦信号中断，可以重新加入');});},
 onStatus:()=>micUi(),onPeers:()=>micUi()
});
voice.onSpeaking=(seat,on)=>sound.speaking(seat,on);
voice.push=store('pressTalk')===true;
const stopHold=bindPush(voice,$('push'),micUi);
const levels={easy:'轻松',normal:'普通',hard:'困难'};
const conditions={first:'先出完即胜',elimination:'淘汰制'};
const label=color=>COLOR_LABELS[color]||'';
const me=()=>view.seats[view.seat];
let myPortrait=store('portrait');
if(!validPose(myPortrait))myPortrait=0;
async function wear(k){
 if(k!==0&&!validPose(k))return;
 const currentRoom=room;
 if(currentRoom){
   try{await currentRoom.send('portrait',{portrait:k});}
   catch(e){toast(e.message);return;}
   if(room!==currentRoom)return;
 }else{
   me().portrait=k;
   table.seats(view);
 }
 myPortrait=k;
 store('portrait',k);
 if(page==='gege')wardrobe(k);
}
const isHost=()=>view.hostSeat===view.seat;
const guest=()=>view.roomId&&view.phase==='lobby';
const blocked=()=>app.hasAttribute('inert')||atHome()||opening.box.open||!room&&sheet.open;
const actionIcons={start:'play',practice:'magic',again:'repeat',rematch:'repeat',restart:'play',startRoom:'play',
 friends:'people',join:'people',leaveAsk:'exit',leave:'exit',credits:'palette',addAi:'add',removeAi:'minus',
 new:'dice',create:'add',results:'trophy',startVoice:'mic',hang:'exit',mixer:'sliders',resumeVoice:'sound',doChallenge:'question'};
function bodyButton(name,title,css='soft',data=''){
 const g=actionIcons[name];
 const visual=g&&!title.includes('<i ')?icon(g):'';
 return '<button type="button" class="'+css+'" data-action="'+name+'" '+data+'>'+visual+title+'</button>';
}
function fabricButtons(){
 const current=document.documentElement.dataset.cloth;
 return '<div class="clothRow"><strong>牌桌颜色</strong><div class="clothSet" role="group" aria-label="牌桌颜色">'+
 Object.entries(cloths).map(([key,item])=>bodyButton('cloth','<span class="sampleFabric">'+icon('check')+'</span>'+item.title,
  'textile','data-fabric="'+key+'" aria-pressed="'+(current===key)+'"')).join('')+'</div></div>';
}
function panelPage(name,title,html,locked=false,preserve=false){
 table.pickup.cancel();stopHold();
 const oldY=preserve?panel.scrollTop:0;
 if(!room)clearTimeout(botTimer);
 if(name!=='color'){pendingCard=null;table.choose(null);}
 page=name;sheet.dataset.page=name;sheet.dataset.locked=locked?'yes':'no';
 const marks={gege:'heart',settings:'sliders',voice:'mic',menu:'cards',practice:'magic',friends:'people',
   lobby:'people',credits:'palette',rules:'help',new:'dice',results:'trophy',record:room?'chat':'note',
   invite:'copy',confirmChallenge:'question',color:'swatch',leaveAsk:'exit'};
 $('heading').innerHTML=(marks[name]?icon(marks[name]):'')+fmt(title);sheet.querySelector('[data-action="close"]').hidden=locked;
 sceneHeading(name);
 panel.innerHTML=html;
 for(const slider of panel.querySelectorAll('input[type=range]'))slider.style.setProperty('--fill',slider.value+'%');
 if(!sheet.open)sheet.showModal();
 panel.scrollTop=oldY;
 if(!preserve){$('heading').tabIndex=-1;$('heading').focus({preventScroll:true});}
}
function dismiss(force=false){
 if(!force&&sheet.dataset.locked==='yes')return;
 page='';pendingCard=null;table.choose(null);
 if(sheet.open)sheet.close();
 if($('toast').parentNode!==document.body){$('toast').hidden=true;document.body.append($('toast'));}
 schedule();
}
sheet.addEventListener('cancel',ev=>{ev.preventDefault();if(sheet.dataset.locked!=='yes')back();});
sheet.addEventListener('click',ev=>{
 if(ev.target!==sheet)return;
 const b=sheet.getBoundingClientRect();
 if(sheet.dataset.locked!=='yes'&&(ev.clientX<b.left||ev.clientY<b.top||ev.clientX>b.right||ev.clientY>b.bottom))back();
});
function audioUi(){
 const on=sound.wanted && sound.enabled;
 const waiting=!on && sound.wanted && !!sound.loading;
 const action=waiting?'取消加载':on?'暂停':'播放';
 const button=$('sound');
 panel.querySelector('.hearLine')?.classList.toggle('playing',!!sound.narrating);
 button.dataset.state=waiting?'loading':on?'playing':'off';
 button.classList.toggle('active',on);
 button.setAttribute('aria-pressed',String(on));
 button.setAttribute('aria-busy',String(waiting));
 button.setAttribute('aria-label',action+'背景音乐');
 button.title=action+' · '+sound.song.name;
 if($('musicToggle')){
   $('musicToggle').setAttribute('aria-pressed',String(on));
   $('musicToggle').textContent=waiting?'取消加载':on?'已开启':'已关闭';
   $('musicList').value=sound.song.id;
 }
}
function micUi(){
 const push=voice.active&&voice.push&&!!room;
 const button=$('push');
 button.hidden=!push;
 button.setAttribute('aria-pressed',String(!!push&&!voice.muted));
 const instruction=push&&!voice.muted?'正在说话':'按住说话';
 if(button.lastElementChild.textContent!==instruction)button.lastElementChild.textContent=instruction;
 const state=voice.active?(voice.muted?'已静音':'麦克风开'):voice.starting?'授权中':'连麦';
 const b=$('mic');b.classList.toggle('active',voice.active&&!voice.muted);
 if(b.dataset.state!==state){
   b.innerHTML=icon(voice.muted?'mute':'mic')+'<span>'+state+'</span>';b.dataset.state=state;
 }
 const peers=voice.peerCount;
 b.setAttribute('aria-label',state+'，连通 '+peers+' 人，语音设置');
 if($('voiceState'))$('voiceState').textContent=voice.active?(voice.muted?'已静音':'麦克风开启')+' · 已连通 '+peers+' 人':voice.status;
 for(const name of panel.querySelectorAll('[data-voice-seat]')){
   const n=Number(name.dataset.voiceSeat),source=voice.peers.get(n);
   const ok=source?.pc.connectionState==='connected'||['connected','completed'].includes(source?.pc.iceConnectionState);
   const label=n===voice.seat?voice.active?voice.muted?'已静音':'已开麦':'未开麦':ok?source.audio?.muted?'本机已屏蔽':'已连通':source?'连接中':'未连通';
   const el=name.querySelector('small');
   if(el&&el.textContent!==label)el.textContent=label;
   name.classList.toggle('joined',n===voice.seat?voice.active:ok);
 }

 if($('micHint'))$('micHint').textContent=voice.active?(voice.muted?'静音':'开麦')+' · 已连通 '+peers+' 人':'房间连麦';
 if($('resumeVoice'))$('resumeVoice').hidden=!voice.playbackBlocked;
}
function cachedSolo(){
 const saved=store('solo',undefined,true);
 if(saved?.state?.players?.length>=2&&saved.state.players[0]?.hand&&Array.isArray(saved.state.drawPile)&&saved.state.profile)return saved;
 return startSolo('special',homeOptions);
}
function start(preset='',next=false){
 hideHome();
 clearTimeout(botTimer);clearTimeout(endTimer);dismiss(true);view=null;freezeOrigin=null;
 const starter=next?(solo.starter||'fixed'):preset?'fixed':homeOptions.starter;
 solo=next?{...solo,preset:'',state:nextRound(solo.state,randomSeed()),event:null,seq:0}:startSolo(preset,homeOptions);
 solo.starter=starter;
 let draw=null;
 if(starter==='roll'){
   draw=makeOpening(solo.state.players.length,randomSeed);
   solo.state=applyOpening(solo.state,draw);
 }
 presentSolo(false,draw,!preset);
}
function presentSolo(animate=true,draw=null,fresh=false){
 store('solo',solo,true);
 applyView({...projectLocal(solo.state,solo.seq,solo.event),opening:draw,fresh},animate);
}
function localMove(type,data={},robot=false){
 if(!solo||room||view.phase!=='playing')return;
 const s=solo.state;
 if(!robot&&s.turn!==0)return;
 const next=robot?aiAction(s,solo.difficulty):command(s,type,data);
 const event=tableChange(s,next);
 if(!event&&s.phase===next.phase){toast(next.flash||'这步现在不能走');return;}
 solo={...solo,state:next,seq:solo.seq+1,event};presentSolo(true);
}
function schedule(){
 clearTimeout(botTimer);
 if(room||!view||view.phase!=='playing'||view.myTurn||document.hidden||blocked())return;
 const speed=store('speed')||'normal';
 const n={quick:530,normal:1140,slow:1870}[speed]||1140;
 const delay=view.event?.type==='uno'?Math.max(n*.74,440):
    view.event?.type==='challenge'?Math.max(1740,n):n;
 botTimer=setTimeout(()=>{if(!room&&view&&!view.myTurn&&!blocked()&&!document.hidden)localMove('ai',{},true);},delay);
}
function applyView(v,animate=true){
 const last=view;
 if(Boolean(v.roomId)!==Boolean(room))return;
 const sameRound=last&&last.roomId===v.roomId&&last.round===v.round;
 const changed=!sameRound||v.phase!==last?.phase||v.seq!==last?.seq;
 const current=animate&&changed&&sameRound&&v.seq===last.seq+1&&!document.hidden&&!passive;
 const origin=current&&v.event?.who===v.seat&&v.event?.type==='play'?(freezeOrigin||table.position(v.event.card.id)):null;
 if(!sameRound||!animate)sound.reset();
 view=v;
 if(!v.roomId)me().portrait=myPortrait;
 sound.progress(v);
 if(v.roomId){
   voice.sync(v);
   if(page==='voice'&&voiceList(last)!==voiceList(v))voicePanel(true);
   const id=v.messages.at(-1)?.id||'';
   if(id!==unread){
      if(page==='record')refreshLog();
      else $('record').querySelector('em').hidden=!id||v.messages.at(-1)?.seat===v.seat;
      if(last?.roomId===v.roomId&&v.round===last.round&&last.phase==='playing'&&!passive&&v.messages.length)
        react(v.messages.at(-1),v);
      unread=id;
   }
 }
 if(changed){
   if(!sameRound||!animate){clearTimeout($('toast').timeout);$('toast').hidden=true;}
   clearTimeout(endTimer);freezeOrigin=null;
   if(['color','inspect','results','lobby','confirmChallenge'].includes(page)&&v.phase!=='lobby')dismiss(true);
   if(last?.phase==='lobby'&&v.phase==='playing')dismiss(true);
   if(opening.box.open)opening.close();
   table.render(v,v.roomId?'':solo?.preset||'',current,origin);
   const begin=!sameRound&&v.phase==='playing'&&v.seq===0;
   const deal=()=>{
     if(view?.round===v.round&&view?.seq===0&&view?.roomId===v.roomId)table.dealOpen?.(v,sound);
     schedule();
   };
   if(begin)stopHold();
   if(begin&&v.opening&&(v.openingAge||0)<v.opening.duration){
     opening.show(v,v.opening,v.openingAge||0,normal=>{if(normal)deal();else schedule();});
   }else if(begin&&(v.fresh||(v.roomId&&last&&(!v.opening||v.openingAge<v.opening.duration+100))))deal();
   if(current){
     sound.trigger(v.event,v,!!origin?.held);
     // Challenge and penalty results are on the cloth and in the live log.
   }
   if(v.needColor&&!app.hasAttribute('inert'))colorPanel();
   if(v.phase==='over'&&!app.hasAttribute('inert')){
     endTimer=setTimeout(()=>{if(view.phase==='over'&&!page)results();},current&&!reduceMotion()?1130:0);
   }
   if(page==='record')refreshLog();
   schedule();
 }else{
   table.v=v;
   if(v.phase!=='lobby')table.seats(v);
   if(page==='results'&&JSON.stringify([v.rematchVotes,v.rematchNeeded,v.hostSeat,v.seats])!==JSON.stringify([last.rematchVotes,last.rematchNeeded,last.hostSeat,last.seats]))results(true);
 }
 if(v.phase==='lobby'&&(!page||page==='lobby'))lobby();
 if(!v.roomId)$('record').querySelector('em').hidden=true;
}
async function send(type,extra={}){
 if(!room||inFlight)return;
 inFlight=true;
 try{await room.send(type,extra);}
 catch(e){freezeOrigin=null;toast(e.message);}
 finally{inFlight=false;}
}
function act(type,data={}){
 if(!view.myTurn||inFlight||opening.box.open)return;
 if(room){
   const payload={seq:view.seq,round:view.round};
   if(data.cardId)payload.cardId=data.cardId;
   if(data.chosenColor||data.color)payload.color=data.chosenColor||data.color;
   void send(type,payload);
 }else localMove(type,data);
}
table.canLift=()=>!!view?.myTurn&&!inFlight&&!opening.box.open&&!sheet.open;
table.place=(id,pose)=>{if(!sound.touched)sound.unlock();play(id,pose);};
table.liftSound=release=>sound.foley.lift(release);
function play(id,pose=null){
 if(inFlight||!view?.selfHand)return;
 const card=view.selfHand.find(c=>c.id===id);
 if(!card)return;
 if(!view.myTurn){toast(view.phase==='over'?'本局已结束':'还没轮到你',1250);return;}
 if(!view.legal.includes(id)){
   const why=card.kind==='wild4'&&room&&view.profile==='legacy'?'好友房原规则下，有当前色牌时不能出 +4':
      view.pendingDraw?'当前有罚牌，只能接亮起的牌或抽牌':view.drewCard?'可以出刚摸到的牌、万能牌或选择过牌':'需要同色、同数字或相同功能';
   toast(why,1800);return;
 }
 freezeOrigin=pose||table.position(id);
 if(!card.color){pendingCard=card;table.choose(id);colorPanel();return;}
 act('play',{cardId:id});
}
function colorPanel(){
 const c=pendingCard;
 const counts=color=>view.selfHand.filter(x=>x.color===color).length;
 const risk=c?.kind==='wild4'&&counts(view.currentColor)>0;
 panelPage('color',c?.kind==='wild4'?'加四 · 指定颜色':'指定下一种颜色',
  '<div class="picker">'+(c?'<img class="sample" alt="'+describeCard(c)+'" src="'+asset(c.image)+'">':'')+
  '<div class="swatches">'+['r','y','g','b'].map(k=>bodyButton('color',gem(k)+'<span>'+label(k)+'色<small>手中 '+counts(k)+' 张</small></span>','swatch tint '+k,'data-color="'+k+'"')).join('')+'</div></div>'+
  (risk?'<p class="explain">你还握有'+label(view.currentColor)+'色牌。下家质疑成功，你要抽 '+(view.pendingDraw+4)+' 张。</p>':
   '<p class="explain">选定后立即出牌。'+(view.pendingDraw&&c?.kind==='wild'?'本轮罚牌会转给下家。':'')+'</p>'),!!view.needColor);
}
function choose(color){
 const c=pendingCard;const has=view.needColor;
 if(!has&&!c)return;
 dismiss(true);
 if(has)act('color',{color});else act('play',{cardId:c.id,chosenColor:color});
}


function option(id,title,choices,value,extra=''){
 return '<label class="row"><span>'+title+'</span><select id="'+id+'" '+extra+'>'+
   Object.entries(choices).map(([key,name])=>'<option value="'+key+'" '+(String(value)===key?'selected':'')+'>'+name+'</option>').join('')+'</select></label>';
}
// Keep the measured table in place behind the menu. Only an explicit play
// action reveals it and starts the computer's turn.
function showHome(){
 if(!home){
   home=document.createElement('section');
   home.id='campusMenu';
   home.setAttribute('aria-label','南小红 UNO 主菜单');
   home.innerHTML='<div class="campusView" aria-hidden="true">'+landscape()+
     '<div class="campusCast">'+pose(9,'campusHost')+
     '<div class="campusFan">'+['b5','y8','d2-r'].map(card=>'<img alt="" draggable="false" src="'+asset(card+'.webp')+'">').join('')+'</div></div></div>'+
     '<div class="campusActions"><h1>南小红 <b>UNO</b></h1>'+
     bodyButton('playSolo',icon('play')+'<span></span>','primary')+
     '<div class="campusModes">'+bodyButton('new','随机新局')+bodyButton('friends','好友房')+'</div>'+
     '<div class="campusTools">'+bodyButton('practice','特效练习','')+
       bodyButton('rules',icon('help')+'玩法说明','')+bodyButton('settings',icon('sliders')+'牌桌设置','')+'</div></div>';
   app.after(home);
 }
 home.querySelector('[data-action="playSolo"] span').textContent=
   solo.preset==='special'&&solo.seq===0?'开始体验':'继续对局';
 home.hidden=false;
 app.dataset.home='true';
 clearTimeout(botTimer);
 dismiss(true);
}
function hideHome(){
 if(home)home.hidden=true;
 delete app.dataset.home;
}
function menu(){
 if(atHome())return dismiss(true);
 const line=room?'好友房 '+fmt(view.roomId)+' · '+conditions[view.winCondition]+' · '+profiles[view.profile]:
   (view.seats.length+' 人 · '+levels[solo.difficulty]+'电脑 · '+conditions[view.winCondition]);
 panelPage('menu','南小红 UNO','<p class="subtitle">'+line+'</p>'+
 '<div class="buttons">'+bodyButton('close',icon('play')+'返回牌桌','primary')+
 (room?bodyButton('invite',icon('copy')+'房间信息'):bodyButton('new',icon('dice')+'随机新局'))+
 (room?bodyButton('voice',icon('mic')+'语音连麦'):bodyButton('practice','特效练习'))+
 (room?bodyButton('leaveAsk','离开房间'):bodyButton('friends',icon('people')+'好友房'))+
 bodyButton('record',icon('note')+(room?'聊天与记录':'牌局记录'))+
 bodyButton('rules',icon('help')+'玩法说明')+
 bodyButton('settings',icon('sliders')+'牌桌设置')+
 (document.fullscreenEnabled?bodyButton('full',icon('full')+(document.fullscreenElement?'退出全屏':'全屏牌桌')):bodyButton('credits','美术与音乐'))+
 '</div>'+(embedded&&!room&&view.phase==='playing'?bodyButton('home','返回主菜单','secondary block'):'')+
 (view.phase==='over'?bodyButton('results','查看本局结算','secondary block'):''));
}
function newPanel(){
 const o=homeOptions;
 panelPage('new','随机新局',
   option('players','入座人数',{2:'2 人',3:'3 人',4:'4 人'},o.count)+option('level','电脑难度',levels,o.level)+
   option('starter','先手方式',starters,o.starter)+option('win','胜负方式',conditions,o.win)+option('ruleset','加四规则',profiles,o.profile)+
   '<p class="explain" id="newTip"></p><div class="buttons">'+bodyButton('menu','返回')+bodyButton('start','发牌','primary')+'</div>');
 newTip();
}
function newTip(){
 const roll=$('starter').value==='roll';
 panel.querySelector('[data-action="start"]').innerHTML=icon(roll?'dice':'play')+(roll?'掷骰开局':'发牌');
 $('newTip').textContent=(roll?'每人掷一颗骰子，点数最高者先出，同点者加掷。':'你先出牌。')+($('ruleset').value==='duel'?'电脑也会质疑。失败时抽取整叠罚牌，再加 2 张。':'允许出 +4，玩家质疑失败时固定抽 6 张。')+'随机洗牌将替换当前人机局。';
}
function practice(){
 panelPage('practice','特效练习','<p class="subtitle">用固定开局重试。选择后将替换当前人机局。</p><div class="choices">'+
   [['special','功能牌开局','红反转、红 +2、加四选色'],['choice','变色与禁止','用黄禁止跳过下家，或用变色牌指定颜色'],
    ['finish','双人残局','先喊 UNO，打出反转，再出最后一张'],
    ['transfer','变色转罚','红格格出了 +4，试着把罚牌转给下家'],
    ['red','接到 +4 · 可以叠牌','出牌前是红色，可叠 +4 或质疑'],['blue','接到 +4 · 无牌可接','可选择质疑或直接抽牌'],
    ['many','20 张手牌','试试排序、左右滑动和长按看牌']].map(([p,t,sub])=>
     bodyButton('preset',pose(({special:8,choice:12,transfer:9,finish:14,many:6,red:4,blue:7})[p],'guideThumb')+'<span><strong>'+t+'</strong><small>'+sub+'</small></span>'+icon('arrow'),'soft choice','data-preset="'+p+'"')).join('')+'</div>');
}
function range(key,title,value){
 return '<label class="row slider"><span>'+title+'</span><input data-volume="'+key+'" type="range" min="0" max="100" step="1" value="'+Math.round(value*100)+'"><output>'+Math.round(value*100)+'%</output></label>';
}
const packs={zh:'中文',en:'English',classic:'原版中文'};
let sampleIndex=0;
function castPanel(){
 const c=sound.calls;
 return '<section class="voiceBox" aria-label="角色报牌">'+
  '<div class="row"><strong>角色报牌</strong><div class="inline">'+
  bodyButton('testVoice',icon('play')+'<span class="auditionMeter" aria-hidden="true"><i></i><i></i><i></i></span>试听','linkBtn hearLine')+
  bodyButton('calls',c.enabled?'已开启':'已关闭','switch','id="callToggle" aria-pressed="'+c.enabled+'"')+'</div></div>'+
  '<div class="voicePacks" role="group" aria-label="报牌声音">'+
   Object.entries(packs).map(([key,label])=>bodyButton('voicePack',label,'voicePack','data-pack="'+key+
    '" aria-pressed="'+(key===c.preset)+'" title="选择并试听'+label+'"')).join('')+
  '</div><div id="callModes"'+(c.preset==='classic'?' hidden':'')+'>'+
  option('callMode','播报范围',{key:'关键时刻',full:'每张牌'},c.detail?'full':'key')+'</div>'+
  range('call','报牌音量',c.volume)+'</section>';
}
function showVoiceChoice(){
 const c=sound.calls;
 if(!$('callToggle'))return;
 $('callToggle').textContent=c.enabled?'已开启':'已关闭';
 $('callToggle').setAttribute('aria-pressed',String(c.enabled));
 $('callModes').hidden=c.preset==='classic';
 for(const el of panel.querySelectorAll('[data-pack]'))el.setAttribute('aria-pressed',String(el.dataset.pack===c.preset));
}
function settings(){
 const quality=table.scene.quality;
 panelPage('settings','牌桌设置','<div class="settingSplit"><div class="lookBox">'+fabricButtons()+
  '<div class="row profileLine"><strong>我的头像</strong>'+bodyButton('gege','<img alt="" src="'+asset(portraitFile(me(),view.seat))+'">'+'更换头像'+icon('chevron'),'linkBtn portraitLink')+'</div></div>'+
  castPanel()+
  '<section class="musicBox" aria-label="音乐与音效"><div class="row"><strong>背景音乐</strong>'+bodyButton('music','已关闭','switch','id="musicToggle"')+'</div>'+
  option('musicList','曲目',Object.fromEntries(tracks.map(t=>[t.id,t.name])),sound.song.id)+
  range('bgm','音乐音量',sound.bgm)+range('sfx','出牌音效',sound.sfx)+'</section>'+
  '<section class="playBox" aria-label="显示与操作">'+option('quality','牌桌画质',{auto:'自动 · 自适应 3D',high:'精细 · 3D',eco:'省电 · 平面牌堆'},quality)+
  option('motion','动画',{auto:'跟随系统',full:'完整动画',still:'减少动态效果'},store('motion')||'auto')+
  (room?'':option('speed','电脑节奏',{quick:'快速',normal:'标准',slow:'慢速'},store('speed')||'normal'))+
  '<p class="subtitle" id="graphicsState"></p></section></div><div class="buttons">'+
  bodyButton('credits','美术与音乐')+bodyButton('close','完成','primary')+'</div>');
 audioUi();graphicsStatus();
}
function graphicsStatus(){
 if(!$('graphicsState'))return;
 const q=$('app').dataset.graphics;
 $('graphicsState').textContent=guest()?'开局后按设备能力启用立体牌堆。':(
  q==='webgl2'?'已启用 3D 牌堆与翻牌。':q==='adaptive'?'已减少 3D 渲染像素以保证操作流畅。':
  q==='eco'?'已使用省电牌堆，保留手牌反馈。':'当前设备使用平面牌堆，仍可正常出牌。');
}
function credits(){
 panelPage('credits','美术与音乐','<div class="campusBadge"><img src="'+asset('nju.png')+'" alt="南京大学"><img src="'+asset('njurc.webp')+'" alt="南京大学红十字会"></div><article class="copy"><h3>手绘牌面与头像</h3><p>南京大学红十字会学生分会「南小红」游戏项目。保留原社团画稿，桌面材质、校园印花与动效为这次本地试玩制作。</p>'+
  bodyButton('gege',icon('heart')+'红格格的动作与造型','soft block')+'<div class="clubScene"><img src="'+asset('north.webp')+'" alt="南京大学北大楼"><img src="'+asset('honggege.webp')+'" alt="红格格"></div><p>北大楼和红格格来自社团已有三维工程。草坪画面取自红格格片头，动作由连续表演与微绒羽版模型渲染。<a href="https://www.nju.edu.cn/ndgk/ndbs/ndxb.htm" target="_blank" rel="noopener noreferrer">南大校标</a>取自学校官网，南大红会会徽取自社团项目。</p><h3>梧桐小夜曲</h3><p>本次试玩原创编曲。电钢琴、贝斯和鼓刷打底，有人只剩三张牌时，木琴和沙锤逐步加入。轻触音符播放，连麦说话或播报时音乐自动减弱。</p>'+
  '<h3>舒缓、欢快与律动</h3><p>沿用社团版旋律，使用 <a href="https://versilian-studios.com/vsco-community/" target="_blank" rel="noopener noreferrer">VSCO 2 Community Edition</a> 的立式钢琴、竖琴、马林巴、低音提琴和铃鼓单音，配合本地合成的电钢琴与打击乐。录音来自 Versilian Studios 和 Ivy Audio，采用 CC0 许可。</p>'+
  '<h3>午后爵士</h3><p>Local Forecast – Slower by Kevin MacLeod (incompetech.com)。原 MP3 未改动，游戏中循环播放。'+
  '<a target="_blank" rel="noopener noreferrer" href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1300011">作品页</a> · <a target="_blank" rel="noopener noreferrer" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>'+
  '<h3>中英文角色报牌</h3><p>使用 <a href="https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice" target="_blank" rel="noopener noreferrer">Qwen3-TTS CustomVoice</a> 预设声线离线合成，逐句选取和混音。原版中文保留社团交付包中用 MeloTTS-Chinese 和 sherpa-onnx 生成的音频。</p>'+
  '<h3>纸牌与骰子</h3><p>采用 Kenney 的 <a href="https://kenney.nl/assets/casino-audio" target="_blank" rel="noopener noreferrer">Casino Audio</a>、<a href="https://kenney.nl/assets/interface-sounds" target="_blank" rel="noopener noreferrer">Interface Sounds</a> 与 <a href="https://kenney.nl/assets/impact-sounds" target="_blank" rel="noopener noreferrer">Impact Sounds</a>（CC0）。纸张、木质敲击与触碰声经剪辑、分层，与本作编写的短旋律混合。</p>'+
  '<details><summary>完整音频署名及许可</summary><pre id="license"></pre></details></article>'+bodyButton('settings','返回设置','soft block'));
 const item=$('license');
 if(globalThis.UNO_CREDITS)item.textContent=globalThis.UNO_CREDITS;
 else fetch(asset('audio-credits.txt')).then(r=>r.text()).then(t=>{item.textContent=t;}).catch(()=>{item.textContent='见资源目录 public/assets/uno/audio-credits.txt';});
}
function instructions(){
 const original=view.profile!=='duel';
 panelPage('rules','这桌怎么玩','<article class="copy"><p class="subtitle">'+conditions[view.winCondition]+' · '+profiles[view.profile]+'</p>'+
  '<h3>谁先出牌</h3><p>随机新局和好友房可选掷骰。每人各掷一颗，最高点先出，最高分同点时只由并列者加掷。练习局保留预设顺序。</p>'+
  '<h3>跟牌与摸牌</h3><p>同色、同数字或相同功能可接，亮边标出你能出的牌。点牌出牌，也可把亮起的牌向上拖到出牌堆再松手。拖回手牌区即可取消，长按可看大图。主动摸到可出的牌后，可以出这张牌、可用的万能牌，或选择过牌。</p>'+
  '<h3>功能牌</h3><p>禁止会跳过下家。反转改变顺序，只剩两人在场时相当于禁止。+2 可接 +2，+4 可接 +2 或 +4。普通变色可把待抽张数转给下家。接受罚抽会跳过本轮。</p>'+
  '<h3>质疑 +4</h3><p>'+(room&&original?'本房间的真人手中有当前色牌时不能打 +4。':'打 +4 前若手里还有原色牌，下家可质疑成功。')+
  '判定依据是出牌前的颜色。质疑成功，出牌者抽整叠，你继续出牌。失败时你'+(original?'抽 6 张':'抽整叠再加 2 张')+'并跳过。</p>'+
  '<h3>喊 UNO</h3><p>还剩两张牌时，出牌前点「喊 UNO」。忘喊并打到一张，会立即罚抽两张。</p>'+
  '<h3>结算</h3><p>首胜制在第一个人出完时结束。淘汰制继续到只剩一人，按出完的先后排名。每位出完的玩家按其余人的手牌得分，数字按牌面，功能牌 20 分，万能牌 50 分。</p>'+
  '<p class="subtitle">键盘可按数字 1–9 出牌，D 摸牌，P 过牌，U 喊 UNO，Esc 打开菜单或返回。</p></article>'+bodyButton('close','回到牌桌','primary block'));
}


function inspect(){
 const t=view.top;
 panelPage('inspect',describeCard(t),'<div class="inspect"><img alt="'+describeCard(t)+'" src="'+asset(t.image)+'">'+
 '<div><h3>'+gem(view.currentColor)+' 当前'+label(view.currentColor)+'色</h3><p>'+fmt(caption(view.event,view)||'这是本局起始牌，功能不结算。')+'</p>'+
 (view.canChallenge?'<p>出牌前为'+label(view.challengeBaseColor)+'色。质疑失败时抽 '+challengeCost(view)+' 张。</p>':'')+
 '<p>'+(view.direction===1?'顺时针':'逆时针')+' · 剩 '+view.drawPileCount+' 张</p></div></div>'+bodyButton('close','返回','primary block'));
}
function confirmChallenge(){
 const c=view.challengeBaseColor;
 panelPage('confirmChallenge','质疑这张 +4？','<div class="explain bigcopy">'+gem(c)+' 出牌前是'+label(c)+'色'+icon('arrow')+
 gem(view.currentColor)+' 现在是'+label(view.currentColor)+'色</div><article class="copy"><p>如果对方打出 +4 时手里还有'+label(c)+'色牌，对方抽 '+view.pendingDraw+' 张，你继续出牌。</p><p>否则你抽 '+challengeCost(view)+' 张，跳过本轮。</p></article>'+
 '<div class="buttons">'+bodyButton('close','再想想')+bodyButton('doChallenge','确认质疑','primary')+'</div>');
}
function results(refresh=false){
 const win=view.winner===view.seat;
 const votes=view.rematchVotes||[],voted=votes.includes(view.seat);
 const title=win?'你赢了！':fmt(view.seats[view.winner].name)+'赢得本局';
 panelPage('results','第 '+view.round+' 局 · 结算','<div class="laurel">'+landscape()+pose(win?13:5,'hero','红格格')+'<h3>'+title+'</h3></div>'+
 '<div class="scores"><div><span>排名</span><span>玩家</span><span>余牌</span><span>累计分</span></div>'+
 view.ranking.map((id,j)=>{
   const s=view.seats[id];return '<div class="'+(j?'':'first')+'"><b>'+(j+1)+'</b><span>'+fmt(s.name)+(id===view.seat&&s.name!=='你'?'（你）':'')+'</span><span>'+s.handCount+'</span><strong>'+s.score+'</strong></div>';
 }).join('')+'</div><p class="subtitle">'+(view.winCondition==='first'?'先出完者获胜，其余按累计分排序。':'淘汰制按出完先后排名。')+'</p>'+
 '<div class="buttons">'+(room?bodyButton('leaveAsk','离开房间'):bodyButton('new','新牌桌'))+
 (room?bodyButton('rematch',(voted?'已同意':'再来一局')+' '+votes.length+'/'+view.rematchNeeded,'primary',voted?'disabled':''):bodyButton('again','再来一局','primary'))+'</div>'+
 (room&&isHost()&&voted?bodyButton('restart','房主直接开下一局','linkBtn block'):'') ,false,refresh);
 if(win&&!refresh){
   void perform(panel.querySelector('.laurel .hero'),'smile');
   table.effects.celebrate();
 }
}
function record(){
 panelPage('record',room?'房间聊天与牌局':'牌局记录',
  (room?'<strong>房间聊天</strong><div id="messages" class="list" aria-live="polite"></div>'+
   '<details id="emojiDeck"><summary>'+icon('smile')+'红格格表情</summary><p class="subtitle">点选一个表情发给同桌好友。</p>'+poseGrid(true)+'</details>'+
   '<form id="chatForm"><input type="text" id="chatText" autocomplete="off" maxlength="200" placeholder="写给同桌的人" aria-label="聊天消息"><button class="primary" type="submit">发送</button></form><hr>':'')+
  '<strong>本局动态</strong><ol id="history" class="list"></ol>'+bodyButton('close','返回','soft block'));
 refreshLog();
}
function refreshLog(){
 if(!$('history'))return;
 $('history').innerHTML=(view.log||[]).slice().reverse().map(x=>'<li>'+fmt(x)+'</li>').join('')||'<li>等待开局</li>';
 if($('messages')){
   const chat=$('messages');
   const last=view.messages.at(-1)?.id||'';
   if(chat.dataset.latest===last)return;
   chat.dataset.latest=last;
   chat.innerHTML=view.messages.map(m=>'<p><b>'+fmt(m.name)+'</b>　'+
     (validPose(m.pose)?pose(m.pose,'chatPose','红格格'):'')+fmt(m.text)+'</p>').join('')||'<p>还没有聊天消息。</p>';
   chat.scrollTop=chat.scrollHeight;$('record').querySelector('em').hidden=true;
 }
}
function friends(){
 if(localFile){
   panelPage('friends','好友房','<div class="copy"><p>单文件版可离线进行完整人机对局。要与好友同桌，可在仓库根目录运行 npm run preview:uno-campus，或双击本地包内的「启动好友房.cmd」。</p></div>'+
   '<a class="primary block" target="_blank" rel="noopener" href="http://127.0.0.1:17771/">打开本机房间服务</a>'+bodyButton('close','继续单人局','soft block'));return;
 }
 const saved=store('room',undefined,true);
 panelPage('friends','好友房','<p class="subtitle">人机局会暂存，离开房间后可以继续。</p>'+
   (saved?.token?bodyButton('resumeRoom','重新连接上次的房间','secondary block'):'')+
   '<label class="row"><span>你的昵称</span><input id="name" placeholder="小红" maxlength="12" autocomplete="off" value="'+fmt(store('name')||'')+'"></label>'+
   bodyButton('create','创建房间','primary block')+'<hr><form id="joinForm"><input id="code" maxlength="4" placeholder="输入四位房间码" aria-label="房间码" autocapitalize="characters" value="'+fmt(roomQuery)+'"><button type="submit" class="secondary">加入房间</button></form>'+
   '<p class="explain">'+(campusSite?'好友打开邀请链接或输入房间码即可加入。请只分享给同桌好友。':loopback()?'当前使用本机服务。可在本机另一个浏览器窗口中打开邀请链接，或添加电脑搭桌。':'同一局域网的设备可用邀请链接加入。请只分享给同桌好友。')+'</p>');
}
const loopback=()=>['localhost','127.0.0.1'].includes(location.hostname);
function inviteLink(){return location.origin+(campusSite?'/games/uno-campus':'/')+'?room='+encodeURIComponent(view.roomId);}
function inviteHtml(){
 return '<div class="roomCode"><span>房间码</span><strong>'+fmt(view.roomId)+'</strong>'+
  bodyButton('copy',icon('copy')+'复制邀请','soft')+'</div>'+
  (!campusSite&&loopback()?'':'<details class="nearby"><summary>'+icon('qr')+'扫码加入</summary><img alt="扫码加入房间" loading="lazy" src="'+(campusSite?'/api/games/uno-campus':'')+'/invite.svg?room='+encodeURIComponent(view.roomId)+'"><small>'+(campusSite?'好友扫码加入':'同一网络的朋友扫码加入')+'</small></details>')+
  '<label id="manualLink" class="manualLink" hidden>选中并复制邀请链接<input readonly aria-label="好友房邀请链接" value="'+fmt(inviteLink())+'"></label>';
}
function invite(){panelPage('invite','房间信息',inviteHtml()+'<p class="explain">'+
 (campusSite?'请只把链接分享给同桌好友。':loopback()?'邀请链接只对当前电脑有效。用另一个窗口打开，就能坐到不同位置。':'在同一局域网打开邀请链接。')+
 '</p><div class="buttons">'+bodyButton('record',icon('note')+'聊天记录')+bodyButton('close','返回','primary')+'</div>');}
async function enter(code='',restore=null){
 if(localFile||room||joining)return;
 joining=true;
 try{
   const name=($('name')?.value||'').trim()||'小红';
   const { Room, joinRoom } = await import('./client.js');
   const auth=restore||await joinRoom(name,code,myPortrait);
   if(!restore)store('name',name);
   store('room',auth,true);
   hideHome();
   if(location.search)history.replaceState(null,'',location.pathname);
   dismiss(true);clearTimeout(botTimer);clearTimeout(endTimer);view=null;
   room=new Room(auth,v=>applyView(v),status=>{const el=$('link');el.hidden=!status;el.textContent=status;},msg=>{
     goSolo();toast(msg);
   });
   const current=room;
   voice.setIce([]);
   void current.voiceServers().then(servers=>{if(room===current)voice.setIce(servers);});
   await current.connect();
   if(voiceReturn&&restore&&room===current&&view)voicePanel();
 }catch(e){
   // Initial state may time out after the server has already assigned a seat.
   // Keep its handle in this tab until the server explicitly rejects it.
   if(room)goSolo(![401,403,404].includes(e.status));
   toast(e.message||'无法连接到房间');
 }finally{joining=false;}
}
function goSolo(keepSeat=false){
 opening.close();stopHold();voice.stop(false);room?.close();room=null;if(!keepSeat)store('room',null,true);inFlight=false;unread='';
 $('link').hidden=true;dismiss(true);view=null;freezeOrigin=null;
 solo=cachedSolo();presentSolo(false);
}
function leaveAsk(){
 panelPage('leaveAsk','离开好友房？','<p class="explain">'+(view.phase==='lobby'?'离开会让出当前座位。':'离开会结束你的连麦，当前座位将交给电脑托管。')+'你可以继续刚才的人机局。</p>'+
  '<div class="buttons">'+bodyButton('backRoom','留在房间')+bodyButton('leave','确认离开','primary')+'</div>',true);
}
function lobby(){
 const v=view,host=isHost(),ai=v.seats.some(s=>s.kind==='ai');
 const list=Array.from({length:4},(_,i)=>{
   const s=v.seats[i],vacant=!s||s.kind==='empty';
   return '<div class="lobbySeat" data-uno-seat="'+i+'">'+(vacant?'<div class="empty">+</div><span>空位</span>':
    '<div class="avatar"><span class="enamel"></span><img src="'+asset(portraitFile(s,i))+'" alt=""><span class="talk"></span>'+
      (i===v.seat?bodyButton('gege',icon('sliders'),'changeAvatar','aria-label="更换我的头像" title="更换头像"'):'')+'</div><span>'+
      fmt(s.name)+(i===v.seat?'（你）':'')+'</span><small>'+(s.isHost?'房主':s.kind==='ai'?'电脑':s.connected?'已入座':'掉线')+'</small>')+'</div>';
 }).join('');
 const extras=host?'':'disabled';
 const fingerprint=JSON.stringify([v.seats.map(s=>[s.name,s.kind,s.isHost,s.connected,s.portrait]),v.profile,v.difficulty,v.winCondition,v.starter]);
 if(page==='lobby'&&panel.dataset.lobby===fingerprint)return;
 panel.dataset.lobby=fingerprint;
 panelPage('lobby','好友房 · 等待开局','<div class="roomSplit"><section class="roomSide">'+inviteHtml()+
  '<div class="lobby">'+list+'</div>'+
  (host?'<div class="buttons">'+bodyButton('addAi','添加电脑','soft',v.canAddAi?'':'disabled')+
    bodyButton('removeAi','移除电脑','soft',ai?'':'disabled')+'</div>':'')+'</section><section class="roomOptions">'+
  option('roomLevel','电脑难度',levels,v.difficulty,extras)+option('roomStarter','先手方式',starters,v.starter||'fixed',extras)+option('roomRule','胜负方式',conditions,v.winCondition,extras)+
  option('roomProfile','加四规则',profiles,v.profile,extras)+
  '<p class="subtitle">'+(v.profile==='duel'?'允许持同色牌打 +4。质疑失败按待抽总量再加 2 张。':'真人持当前色牌时不能打 +4。质疑失败固定抽 6 张。')+'</p></section></div>'+
  '<div class="buttons roomBar">'+bodyButton('voice',icon('mic')+'<span id="micHint">房间连麦</span>')+bodyButton('record',icon('note')+'聊天')+
  bodyButton('leaveAsk','离开房间')+
  (host?bodyButton('startRoom',v.starter==='roll'?icon('dice')+'掷骰开局':'开始对局','primary',v.canStart?'':'disabled'):'<span class="subtitle">等待房主开局</span>')+'</div>',true,page==='lobby');
 micUi();
}


function voiceList(v){
 return v&&JSON.stringify(v.seats.map(s=>s.kind==='human'?[s.name,s.connected,s.portrait]:null));
}
function voicePanel(refresh=false){
 if(!room)return;
 if(campusSite&&window.top!==window&&document.featurePolicy?.allowsFeature('microphone')!==true){
   const canRestore=store('room',undefined,true)?.token===room.auth.token;
   panelPage('voice','房间连麦',
    '<div class="copy"><p>网站内嵌页无法使用麦克风。可在当前标签页打开独立牌桌，回到同一个座位后再选择是否开麦。</p></div>'+
    (canRestore?'<a class="primary block" target="_top" href="/games/uno-campus/index.html?voice=1">打开独立牌桌</a>':
      '<p>当前浏览器未保存座位，请留在本页继续游戏。</p>')+
    bodyButton('close',guest()?'返回房间':'返回牌桌','soft block'),false,refresh);
   return;
 }
 const humans=view.seats.map((s,i)=>s.kind==='human'?'<div data-voice-seat="'+i+'"><img alt="" src="'+asset(portraitFile(s,i))+'"><span>'+
  fmt(i===view.seat?'你':s.name)+'</span><small></small></div>':'').join('');
 panelPage('voice','房间连麦',
  '<div id="peopleLevel">'+humans+'</div><p class="subtitle" id="voiceState"></p>'+
  option('transmit','发言方式',{open:'自由开麦',hold:'按住说话'},voice.push?'hold':'open',voice.starting?'disabled':'')+
  (voice.push?'<p class="subtitle">进入牌桌，按住发言键或键盘 V 说话，松开静音。</p>':'')+
  '<div class="buttons">'+
   (voice.active?(voice.push?'':bodyButton('mute',icon(voice.muted?'mic':'mute')+(voice.muted?'取消静音':'静音'),'primary'))+bodyButton('mixer','分人调音')+
   bodyButton('resumeVoice','恢复声音','soft','id="resumeVoice" hidden')+bodyButton('hang','退出连麦'):
   bodyButton(voice.starting?'hang':'startVoice',voice.starting?'取消授权等待':'开启麦克风','primary'))+
   bodyButton('close',guest()?'返回房间':'返回牌桌','soft voiceBack')+'</div>'+
  '<div class="copy"><p>每人需自行开启。离开房间后麦克风关闭。</p>'+
  '<p>若听不到声音，可点恢复声音或检查分人调音。跨网络连麦取决于网络和中继配置。</p>'+
   (!window.isSecureContext?'<p>当前为普通 HTTP。请在本机回环地址或受信任的 HTTPS 页中连麦。</p>':'')+'</div>',false,refresh);
 micUi();
}
async function startVoice(){
 if(!room||speakWaiting)return;
 speakWaiting=true;
 const current=room;const request=voice.start();
 if(page==='voice')voicePanel();
 try{
   const ok=await request;
   if(room!==current)return;
   if(page==='voice')voicePanel();
   if(!ok)toast(voice.status);
 }finally{speakWaiting=false;}
}
function back(){
 if(page==='gege'){
   const {origin,name,code}=sheet.gegeData||{};
   sheet.gegeData=null;
   if(origin==='friends'){friends();if($('name'))$('name').value=name||'';if($('code'))$('code').value=code||'';return;}
   if(origin==='credits')return credits();
   if(origin==='settings')return settings();
   if(origin==='lobby'&&guest())return lobby();
   return menu();
 }
 if(view?.needColor){colorPanel();return;}
 if(guest()){lobby();return;}
 dismiss(true);
}
async function action(id,el){
 if(joining&&!view)return;
 switch(id){
  case 'home':return showHome();
  case 'playSolo':
    await firstScene;
    if(atHome()&&!sheet.open){hideHome();schedule();}
    return;
  case 'menu':return guest()?lobby():menu();
  case 'close':return back();
  case 'new':return newPanel();
  case 'start':
    Object.assign(homeOptions,{count:Number($('players').value),starter:$('starter').value,level:$('level').value,win:$('win').value,profile:$('ruleset').value});
    store('options',homeOptions);return start();
  case 'practice':return practice();
  case 'preset':return start(el.dataset.preset);
  case 'settings':return settings();
  case 'cloth':{
    const k=useCloth(el.dataset.fabric);
    store('cloth',k);
    for(const choice of panel.querySelectorAll('[data-fabric]'))choice.setAttribute('aria-pressed',String(choice.dataset.fabric===k));
    return;
  }
  case 'credits':return credits();
  case 'gege':{
    const origin=['friends','credits','settings','lobby'].includes(page)?page:'menu';
    const name=origin==='friends'&&$('name')?$('name').value:null;
    const code=origin==='friends'&&$('code')?$('code').value:null;
    panelPage('gege','红格格',cast(me().portrait)+bodyButton('returnGege','返回','soft block','data-from="'+origin+'"'));
    sheet.gegeData={origin,name,code};wardrobe(me().portrait);
    return;
  }
  case 'returnGege':return back();
  case 'wear':return wear(Number(panel.querySelector('.photoStage')?.dataset.look)||null);
  case 'resetPortrait':return wear(0);
  case 'reel':case 'outfit':return exhibit(el,me().portrait);
  case 'sticker':{
    const k=Number(el.dataset.pose),target=room;
    if(!target||!validPose(k)||el.disabled)return;
    el.disabled=true;
    try{await target.send('chat',{pose:k});
       if($('emojiDeck')&&target===room){$('emojiDeck').open=false;refreshLog();}
    }catch(e){toast(e.message);}finally{el.disabled=false;}
    return;
  }
  case 'rules':return instructions();
  case 'full':
    try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();back();}
    catch{toast('当前浏览器无法切换全屏');}return;
  case 'play':return play(el.dataset.card);
  case 'color':return choose(el.dataset.color);
  case 'deck':if(view.drewCard){toast('已摸到新牌，可以打出或过牌');return;}
    if(view.myTurn)act('draw');else toast('等轮到你时再摸牌');return;
  case 'challenge':return confirmChallenge();
  case 'doChallenge':dismiss(true);return act('challenge');
  case 'draw':case 'pass':case 'uno':return act(id);
  case 'sort':table.sortNext();sound.foley.play('fan',0,.69);return;
  case 'inspect':return inspect();
  case 'record':return record();
  case 'results':return results();
  case 'again':return start('',true);
  case 'friends':return friends();
  case 'create':return enter();
  case 'resumeRoom':{
    const saved=store('room',undefined,true);
    if(saved?.token)return enter('',saved);
    return friends();
  }
  case 'invite':return invite();
  case 'copy':
    try{await navigator.clipboard.writeText(inviteLink());toast('已复制邀请链接');}
    catch{
      const line=$('manualLink');if(!line)return;
      line.hidden=false;
      const field=line.querySelector('input');
      field.focus();field.select();field.setSelectionRange(0,field.value.length);
      field.scrollIntoView({block:'nearest'});
    }return;
  case 'addAi':case 'removeAi':case 'restart':case 'rematch':return send(id);
  case 'startRoom':return send('start');
  case 'leaveAsk':return leaveAsk();
  case 'backRoom':return back();
  case 'leave':{
    voice.stop();const prior=room;const task=prior?.leave();
    goSolo();await task?.catch(()=>toast('已离开本机牌桌，房间会按离线处理'));return;
  }
  case 'music':sound.toggle();return;
  case 'calls':
    sound.calls.toggle();showVoiceChoice();return;
  case 'voicePack':
  case 'testVoice':{
    if(el.dataset.pack){
      if(el.dataset.pack!==sound.calls.preset)sampleIndex=0;
      sound.setNarrator(el.dataset.pack);
    }
    const texts=['加四','乌诺','红反转','你赢了','蓝5'];
    const line=texts[sampleIndex++%texts.length];
    sound.audition(line);showVoiceChoice();
    if(!sound.calls.volume)toast('报牌音量为零');
    else if(!sound.calls.supported)toast('本设备不支持报牌');
    return;
  }
  case 'voice':return voicePanel();
  case 'startVoice':return startVoice();
  case 'mute':if(!voice.push)voice.toggleMute();return voicePanel();
  case 'hang':stopHold();voice.stop();return voicePanel();
  case 'mixer':voice.openMixer();return;
  case 'resumeVoice':await voice.resumeAudio();return micUi();
 }
}
document.addEventListener('click',ev=>{
 if(app.hasAttribute('inert'))return;
 const el=ev.target.closest('[data-action]');if(!el||el.disabled)return;
 if(opening.box.open||sheet.open&&!sheet.contains(el))return;
 if(!['play','draw','pass','deck','sort','color','uno','doChallenge','testVoice','voicePack','music','hang','mute'].includes(el.dataset.action))sound.tap(['close','backRoom','leaveAsk'].includes(el.dataset.action));
 void action(el.dataset.action,el).catch(err=>{console.error(err);toast('操作未完成，请重试');});
});
panel.addEventListener('input',ev=>{
 const el=ev.target;
 if(el.dataset.volume){
   el.style.setProperty('--fill',el.value+'%');
   sound.volume(el.dataset.volume,Number(el.value)/100);el.nextElementSibling.textContent=el.value+'%';
 }
 if(el.id==='code')el.value=el.value.toUpperCase().replace(/[^A-Z2-9]/g,'');
});
panel.addEventListener('change',ev=>{
 const {id,value}=ev.target;
 if(id==='ruleset'||id==='starter')newTip();
 if(id==='musicList')sound.track(value);
 if(id==='callMode')sound.setDetail(value==='full');
 if(id==='transmit'){
   stopHold();voice.push=value==='hold';store('pressTalk',voice.push);
   // Switching modes never unmutes a live track without a separate action.
   if(voice.active)voice.setMuted(true);
   voicePanel();
 }
 if(id==='quality'){store('quality',value);table.scene.choose(value);setTimeout(graphicsStatus,100);}
 if(id==='motion'){store('motion',value);document.documentElement.dataset.motion=value;table.resize();}
 if(id==='speed')store('speed',value);
 if(id==='roomLevel')void send('difficulty',{difficulty:value});
 if(id==='roomStarter')void send('starter',{starter:value});
 if(id==='roomRule')void send('rule',{winCondition:value});
 if(id==='roomProfile')void send('profile',{profile:value});
 if(ev.target.dataset.volume==='sfx')sound.foley.place(0);
});
panel.addEventListener('submit',ev=>{
 ev.preventDefault();
 if(ev.target.id==='joinForm'){
   const id=$('code').value.toUpperCase().trim();
   if(id.length!==4){toast('请输入四位房间码');return;}
   void enter(id);
 }
 if(ev.target.id==='chatForm'){
   const box=$('chatText'),text=box.value.trim();if(!text||!room)return;
   const current=room;
   void current.send('chat',{text}).then(()=>{if(box.value.trim()===text)box.value='';}).catch(e=>toast(e.message));
 }
});
document.addEventListener('keydown',ev=>{
 if(app.hasAttribute('inert')||atHome())return;
 if(sheet.open||opening.box.open||voice.dialog?.open||ev.altKey||ev.ctrlKey||ev.metaKey||ev.repeat||!view)return;
 if(ev.key==='Escape'){ev.preventDefault();menu();return;}
 if(!view.myTurn)return;
 const key=ev.key.toLowerCase();
 if(/^[1-9]$/.test(key)){
    const el=table.hand.children[Number(key)-1];if(el)play(el.dataset.card);
 }else if(key==='d'&&!view.drewCard)act('draw');
 else if(key==='p'&&view.drewCard)act('pass');
 else if(key==='u'&&view.canCallUno)act('uno');
});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
   passive=true;clearTimeout(botTimer);table.effects.clear();$('peek').hidden=true;
 }else{
   clearTimeout(window.visibleDelay);
   window.visibleDelay=setTimeout(()=>{passive=false;},210);schedule();
 }
});
window.addEventListener('pagehide',()=>{
 clearTimeout(botTimer);stopHold();voice.dispose();room?.close();sound.reset();sound.pause();
});
window.addEventListener('pageshow',e=>{if(e.persisted&&room)location.reload();else if(e.persisted)schedule();});
// Bind handlers and paint the first hand before the controls become interactive.
export async function mountTable() {
  audioUi();
  micUi();
  solo = cachedSolo();
  presentSolo(false);
  const restored = !localFile && store('room', undefined, true);
  const reconnect = restored?.roomId && restored?.token;
  if (embedded && !roomQuery && !reconnect && !view.needColor && view.phase === 'playing') showHome();
  await revealFirstHand(app, $('startup'));
  // Warm the final pile underneath the opaque menu, before a fast click
  // can expose the paper fallback. Standalone launches retain the fast path.
  if (atHome()) firstScene = table.scene.show(view, null);
  else {
    const initial = view;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (view === initial && !table.scene.world && !table.scene.busy) void table.scene.show(view, null);
    }));
  }
  if (roomQuery && roomQuery !== restored?.roomId) friends();
  else if (reconnect) void enter('', restored);
  else if (view.needColor) colorPanel();
  else if (view.phase === 'over') results();
  else schedule();
}
