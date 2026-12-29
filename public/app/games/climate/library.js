import {h} from '../../core/dom.js';
import {symbol,compass} from './scene.js';
import {SCRIPTS,PLAYER_SETUP,ROLES,ROLE_IDS,CATEGORY,WEATHER,WEATHER_IDS,PORTRAIT,ICON,WEATHER_ART} from './data.js';
import {guide,privacyNotice} from './session.js';

export const box=(cls,...kids)=>h('div',{class:cls},...kids);
export const txt=(tag,text,cls='')=>h(tag,{text,class:cls});
export const hint=text=>txt('p',text,'cs-hint');
export const art=(src,alt='',cls='')=>h('img',{src,alt,class:cls,draggable:'false',decoding:'async'});
export const label=id=>id==='vagrant'?'流浪汉（结对员）':ROLES[id]?.name;
// Never suppress an immediate request to conceal the screen.
export function button(text,action,cls='',icon='',{allowRepeat=icon==='cover',...opts}={}){
  return h('button',{class:'cs-btn '+cls,type:'button',...opts,on:{click:e=>{
    if (!e.currentTarget.isConnected || e.currentTarget.disabled || e.currentTarget.closest('[inert]') || document.hidden || (!allowRepeat&&e.detail>1)) return;
    action(e);
  }}},icon?symbol(icon):null,text);
}
export const tool=(name,icon,act,on)=>button(null,act,'cs-tool',icon,{
  allowRepeat:['cover','sound','muted','motion','still'].includes(icon),title:name,aria:{label:name,...(typeof on==='boolean'?{pressed:String(on)}:{})}});
export const panel=(title,...kids)=>h('section',{class:'cs-panel'},title?txt('h3',title):null,...kids);
export const row=(...kids)=>box('cs-row',...kids);
export function select(title,items,value,change,placeholder='请选择'){
  return h('select',{aria:{label:title},on:{change:e=>change(e.target.value||null)}},
    h('option',{value:'',selected:!value},placeholder),items.map(([id,name])=>h('option',{value:id,selected:id===value},name)));
}
export function card(id,large=false) {
  const w=WEATHER[id];const r=ROLES[id];
  if(w)return box('cs-print cs-weather-print'+(large?' is-large':''),art(WEATHER_ART(id),w.name));
  return box('cs-print '+(large?'is-large':''),art(PORTRAIT(id),r.name),
    txt('span',r.name,'cs-ribbon'),txt('span',r.title,'cs-cardTitle'),txt('span',CATEGORY[r.category].label,'cs-cardCat'));
}
export function splash(app){
  const {go}=app;
  return box('cs-landing',
    h('div',{class:'cs-photo',aria:{hidden:'true'}},h('canvas',{class:'cs-rain'})),
    h('div',{class:'cs-rim',aria:{hidden:'true'}},[1,2,3,4].map(()=>h('i'))),
    h(location.protocol==='file:'?'div':'a',{class:'cs-origin',...(location.protocol==='file:'?{}:{href:'/community#games',data:{native:'true'},'aria-label':'返回内建广场',title:'返回内建广场'})},art('/assets/nju-red-cross-emblem-128.webp'),txt('span','南京大学红十字会')),
    box('cs-lobbyTools',app.tools()),
    box('cs-front',
      box('cs-overline',h('i'),compass(),h('i')),
      h('h1',{class:'cs-title'},'气候哨兵'),
      box('cs-tagline',h('i'),txt('span','韧性社区'),h('i')),
      box('cs-facts',txt('span','5–13 名玩家'),h('i'),txt('span','1 名协调员'),h('i'),txt('span','50–70 分钟')),
      box('cs-enter',
        button([txt('span',app.game?'继续主持':'开始游戏'),symbol('begin')],()=>go(app.game?'grimoire':'setup'),'cs-gold cs-start','',{allowRepeat:!app.game}),
        app.game?button('开局设置',()=>go('setup'),'cs-glass'):app.saved?button('恢复上局',app.restore,'cs-glass','restore'):
          app.online?button(app.online.client.saved?'重连房间':'好友联机',()=>go('online'),'cs-glass','link'):
          app.openTable?button([compass(),txt('span','3D 牌桌')],app.openTable,'cs-glass ct-open','',
            {title:'查看公开示例和三维模型'}):null),
      h('nav',{class:'cs-quick',aria:{label:'图鉴与规则'}},
        [['roles','角色图鉴','card'],['weather','天气图鉴','storm'],['rules','玩法说明','book']].map(([id,name,ico])=>button(name,()=>go(id),'cs-text',ico)))),
    app.error?txt('p',app.error,'cs-message'):null,
    button('南京大学 · 左涤江天文台',()=>app.inspect('credits'),'cs-source'));
}

export function lightCards(root){
  let cardEl=null;
  const reset=()=>{
    if(!cardEl)return;
    cardEl.classList.remove('is-lit');
    for(const key of ['--cx','--cy','--rx','--ry'])cardEl.style.removeProperty(key);
    cardEl=null;
  };
  const over=e=>{
    if(e.pointerType==='touch'||root.classList.contains('cs-still'))return reset();
    const holder=e.target.closest('.cs-collect,.cs-person,.cs-enlarge,.cs-forecastBtn,.cs-detailArt');
    const printed=holder?.querySelector('.cs-print');
    if(printed!==cardEl)reset();
    if(!printed)return;
    cardEl=printed;
    const rect=holder.getBoundingClientRect();
    const point=(p,a,b)=>Math.min(1,Math.max(0,(p-a)/b));
    const x=point(e.clientX,rect.left,rect.width);
    const y=point(e.clientY,rect.top,rect.height);
    const style=cardEl.style;
    style.setProperty('--cx',(x*105-5).toFixed(1)+'%');
    style.setProperty('--cy',(y*92).toFixed(1)+'%');
    style.setProperty('--rx',((.5-y)*10).toFixed(1)+'deg');
    style.setProperty('--ry',((x-.5)*13).toFixed(1)+'deg');
    cardEl.classList.add('is-lit');
  };
  root.addEventListener('pointermove',over,{passive:true});
  root.addEventListener('pointerleave',reset);
  return ()=>{reset();root.removeEventListener('pointermove',over);root.removeEventListener('pointerleave',reset);};
}

const scriptArt=['cloudy','rainstorm','typhoon'];
const scriptBrief=['六张天气牌，从多云转晴开始。','暴雨、雷电、寒潮接连到来。','首日台风。闷雷的标记将延迟生效。'];
export function setup(app){
  const {config,set}=app;
  const n=config.playerCount,s=SCRIPTS[config.scriptId],roster=s.rosters[n];
  const seedField=h('input',{type:'number',min:1,max:4294967295,inputmode:'numeric',value:String(config.seed),aria:{label:'发牌种子'},
    on:{input:e=>{config.seed=e.target.valueAsNumber;}}});
  return box('cs-setup',
    box('cs-setHeading',txt('h2','开局设置'),hint(app.openTable?
      '发牌前请停止投屏。要展示公开桌，请先点“遮屏”。':'协调员单独操作，发牌前请收起投屏。')),
    box('cs-setupGrid',
      box('cs-config',
        panel('围桌人数',hint('只计算玩家，协调员另计。'),
          box('cs-numbers',Object.keys(PLAYER_SETUP).map(k=>button(k,()=>set({playerCount:+k}),+k===n?'is-picked':'','',
            {aria:{pressed:String(+k===n),label:k+' 人'}}))),
          box('cs-mix',Object.keys(CATEGORY).map(key=>box('cs-mixItem',txt('b',PLAYER_SETUP[n][key]),txt('span',CATEGORY[key].label))))),
        panel('发牌设置',
          box('cs-field',txt('span','种子'),seedField,tool('随机选择种子','dice',()=>set({seed:1+Math.floor(Math.random()*4294967294)}))),
          h('label',{class:'cs-check'},h('input',{type:'checkbox',checked:config.useHoarder,on:{change:e=>{config.useHoarder=e.target.checked;}}}),'启用囤积者替换'),
          hint('种子相同可复现发牌。上方人数按替换前计算。'))),
      box('cs-scripts',
        box('cs-scriptList',Object.values(SCRIPTS).map((sc,i)=>{
          const active=sc.id===s.id;
          return button([
            box('cs-image',art(WEATHER_ART(scriptArt[i]))),
            txt('small',sc.level),txt('strong',sc.name),txt('span',scriptBrief[i]),
            active?box('cs-picked',symbol('check')):null
          ],()=>set({scriptId:sc.id}),'cs-script '+(active?'is-picked':''),'',{aria:{pressed:String(active)}});
        })),
        panel(roster?'本局采用固定名单':'本局按人数随机配牌',
          txt('p',roster?Object.values(roster).flat().map(id=>ROLES[id].name).join('、'):'此人数没有固定名单，使用所选剧本的天气顺序与首领。'),
          h('details',null,h('summary',null,'剧本细则与纸牌变体'),txt('p',s.intro),hint('纸牌变体仅供线下查阅。自动发牌使用上方配置。'),s.variants.map(item=>hint(item)))))));
}

export function setupFoot(app){
  const {playerCount,scriptId}=app.config;
  return box('cs-setupFoot',
    txt('span',playerCount+' 人  ·  '+SCRIPTS[scriptId].name+'  ·  协调员私屏'),
    button(['开始发牌',symbol('begin')],app.deal,'cs-gold'));
}

export function catalogue(app,weather){
  const filter=app.filter;
  const items=weather?WEATHER_IDS:ROLE_IDS.filter(id=>filter==='all'||ROLES[id].category===filter);
  return box('cs-library',
    box('cs-setHeading',txt('h2',weather?'天气图鉴':'角色图鉴'),hint(weather?'每天白天翻开一张。极端日结束时，社区韧性减 1。':'点选原牌查看能力。角色信息只供协调员查阅。')),
    weather?null:h('nav',{class:'cs-filter',aria:{label:'角色类别'}},
      [['all','全部 24'],...Object.entries(CATEGORY).map(([k,v])=>[k,v.label])].map(([key,name])=>
        button(name,()=>app.changeFilter(key),filter===key?'is-picked':'','',{aria:{pressed:String(filter===key)}}))),
    box('cs-collection '+(weather?'is-sky':''),items.map(id=>button([
      card(id),weather?txt('span',WEATHER[id].type==='extreme'?'极端日':'常规天气'):null
    ],()=>app.inspect(id),'cs-collect','',{aria:{label:weather?WEATHER[id].name:label(id)}}))));
}

export function explanation(id,zoom){
  const w=WEATHER[id],r=ROLES[id];
  return box('cs-leaf',zoom?button(card(id,true),()=>zoom(id),'cs-enlarge','',{aria:{label:'放大原卡'}}):card(id,true),box('cs-prose',
    r?art(ICON(id),'','cs-stamp'):null,txt('small',w?(w.type==='normal'?'常规天气':'极端日'):CATEGORY[r.category].label),
    txt('h2',w?w.name:label(id)),txt('h3',w?'对本局的影响':r.title),
    txt('p',w?w.effect:r.ability),hint(w?w.repair:r.note||''),
    r?.alias?.length && id!=='vagrant'?hint('别名　'+r.alias.join('、')):null,
    hint('内容仅用于游戏，实际预警请以当地主管部门发布的信息为准。')));
}

export function rules(){
  return box('cs-manual',txt('h2','玩法说明'),
    panel('开局与阵营',txt('p','一名协调员负责发牌、主持和秘密查验。其余 5 至 13 人围桌，按固定座次依次编号。只由协调员查看魔典。玩家可以口头声明身份，不能展示身份牌。'),
      txt('p','现任灾谣首领离队且无人合法接任时，社区获胜。社区韧性归零，或首领仍在场且灾谣人数达到或超过社区人数时，灾谣获胜。'),
      hint('韧性初始 3，上限 4。大使首次被有效处决时，白天结算额外扣 2 点韧性。按结算后的韧性判断。')),
    panel('从首夜到黎明',h('ol',null,[
      '请全员闭眼，按魔典的固定顺序念出首夜口令。即使角色缺席，也读完相同的口令并留出响应时间。',
      '天亮后翻牌，宣读天气效果。讨论、发言后登记疏散和提名。每位在场玩家每天至多提名一人，不能提名自己。',
      '首轮表决前确认宣讲和后勤支援。每位在场玩家有一票，未填写的票须确认后才按弃权处理。',
      '唯一最高票且达到门槛才处决。通常门槛为在场人数的一半向上取整。山洪日再减一票，最低两票。首轮无人离队且至少两人得票时可复表决，第二名并列者均保留。',
      '结算白天。普通夜依次执行各项口令，核查动作结果，黎明后再公布离队。寒潮的次日禁止提名和表决。'
    ].map(t=>txt('li',t)))),
    panel('保护身份与恢复',txt('p','发牌后，在首夜互认前点「逐人查看身份」。确认座号再翻牌，盖牌后传给下一位。切换窗口会自动盖牌，当前玩家可重新查看。不要将魔典直接交给玩家。'),txt('p',guide),txt('p',privacyNotice),hint('切换标签、收起窗口或离开主持页前先遮屏。公开画面只显示可公布的信息。共享结束后，先停止投屏，再恢复私屏。')),
    panel('天气与查验',txt('p','首次升到 4 点韧性时，协调员会收到当前首领位于奇数或偶数席的提示。阵雨中延迟的查验结果在次日表决结束后交付。抢修只恢复社区阵营的相关行动。'),hint('卡面有简写。行动限制、次数和例外以图鉴中的完整说明为准。')),
    panel('图文说明',hint('角色名称以现有规则正文为准，流浪汉另称结对员。角色插画、铜盾和天气卡沿用社团原稿。牌面和规则只用于本次桌游，未经专业审核不作科普宣传。')));
}
