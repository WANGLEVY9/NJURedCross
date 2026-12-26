/* global window, document, MutationObserver, requestAnimationFrame, getSelection, innerWidth, innerHeight */
// Shared driver for the offline edition. Run from the repository root with a local Playwright installation.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROLES } from '../public/app/games/climate/data.js';

const { chromium }=createRequire(import.meta.url)('playwright');
export const file=path.resolve(process.env.CLIMATE_HTML||'test-results/climate/气候哨兵-双击试玩.html');
export const dir=path.resolve(process.env.CLIMATE_QA||'test-results/climate/audit');
export const hash=src=>createHash('sha256').update(fs.readFileSync(src)).digest('hex');
export const url=pathToFileURL(file).href;
export const key='climate.session.v1';
export const roleNames=Object.values(ROLES).map(r=>r.name);
const forbidden=[...roleNames,'结对员','PRIVATE-CANARY','主持日志','秘密记录','站长误报','行动顺序','夜间口令','推断身份','模拟回复','发牌种子','假面','奇数号','偶数号','提交提名'];
const privateNodes='.cs-roster,.cs-person,.cs-callPanel,.cs-nightFoot,.cs-private,.cs-entry,.cs-history,.cs-dialog,.cs-finale,.cs-unveil,.cs-day,.cs-print:not(.cs-weather-print),select,input';
fs.mkdirSync(dir,{recursive:true});
export const save=(name,v)=>fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(v,null,2)+'\n');
export const launch=(extraArgs=[])=>chromium.launch({headless:true,channel:process.env.CLIMATE_CHANNEL||'msedge',args:['--disable-background-networking',...extraArgs]});

export async function open(browser,width,height,options={}){
  const mobile=width<1000;
  const context=await browser.newContext({offline:true,locale:'zh-CN',viewport:{width,height},
    isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',...options});
  const p=await context.newPage();
  const cdp=await context.newCDPSession(p);
  const errors=[],logs=[],external=[];
  p.setDefaultTimeout(5000);
  p.on('pageerror',e=>errors.push(e.message.slice(0,160)));
  p.on('console',m=>logs.push(m.text().slice(0,500)));
  p.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.resourceType());});
  await p.addInitScript(({forbidden,privateNodes})=>{
    const a=window.__audit={frames:0,mutations:0,leaks:0,reasons:[]};
    function check(type){
      const root=document.querySelector('.cs-app');
      if(!root || root.dataset.screen==='host'||root.dataset.screen==='identity'||root.querySelector('.cs-endReveal'))return;
      a[type]++;
      const text=root.textContent;
      const element=root.querySelector(privateNodes.replace('.cs-dialog,',''));
      const word=forbidden.find(s=>text.includes(s));
      if(element||word){
        a.leaks++;
        const reason=[root.dataset.screen,element?.className,word].join('/');
        if(!a.reasons.includes(reason))a.reasons.push(reason);
      }
    }
    new MutationObserver(()=>check('mutations')).observe(document,{childList:true,subtree:true});
    function frame(){check('frames');requestAnimationFrame(frame);}
    requestAnimationFrame(frame);
  },{forbidden,privateNodes});
  await p.goto(url);
  const ready=()=>p.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode()));
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    // Both offline entries parse the embedded GLB on demand. A loading curtain is not a rendered board.
    const start=performance.now(),table=document.querySelector('.ct-stage');
    while(table?.isConnected&&table.offsetWidth&&table.dataset.render==='loading'){
      if(performance.now()-start>8000)throw Error('3D load timeout');
      await new Promise(r=>requestAnimationFrame(r));
    }
  });
  const b=name=>p.getByRole('button',{name,exact:true});
  const hit=async item=>mobile?item.tap():item.click();
  const tap=async(...names)=>{for(const name of names)await hit(b(name));};
  const screen=()=>p.locator('.cs-app').getAttribute('data-screen');
  const read=()=>p.evaluate(k=>JSON.parse(sessionStorage.getItem(k))?.data??null,key);
  const snap=async name=>{
    await ready();
    await p.screenshot({path:path.join(dir,name+'.png'),animations:'disabled'});
  };
  const counts={frames:0,mutations:0,leaks:0,ax:0,geometry:0};
  async function collect(){
    const a=await p.evaluate(()=>window.__audit);
    for(const k of ['frames','mutations','leaks'])counts[k]+=a[k];
    assert.equal(a.leaks,0,'检测到非私屏残留 '+a.reasons.join(','));
  }
  async function reload(){
    await collect();
    await p.reload();
    await p.locator('.cs-app').waitFor();
  }
  async function geometry(sel,minHeight=0){
    const positions=await p.locator(sel).evaluateAll(nodes=>nodes.map(el=>{
      const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      return {name:el.getAttribute('aria-label')||el.textContent.slice(0,18),x:r.x,y:r.y,w:r.width,h:r.height,
        inView:r.left>=-0.5&&r.right<=innerWidth+.5&&r.top>=-.5&&r.bottom<=innerHeight+.5,
        hit:el.contains(document.elementFromPoint(x,y))};
    }));
    assert.ok(positions.length,sel);
    for(const a of positions){
      assert.ok(a.inView&&a.hit&&a.h>=minHeight,JSON.stringify(a));
      counts.geometry++;
    }
    const overflow=await p.evaluate(()=>[...document.querySelectorAll('.cs-app,.cs-scene,.cs-dialog,.cs-curtain,.cs-public,.cs-publicBody,.cs-privateBody,.cs-nightFoot,.cs-setupFoot')]
      .filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.scrollWidth,el.clientWidth]));
    assert.deepEqual(overflow,[]);
    return positions;
  }
  async function ax(){
    const {nodes}=await cdp.send('Accessibility.getFullAXTree');
    counts.ax++;
    return nodes.flatMap(n=>[n.name?.value,n.description?.value,n.value?.value]).filter(Boolean).join('\n');
  }
  async function safe(expected){
    assert.equal(await screen(),expected);
    const check=await p.evaluate(sel=>{
      const selection=getSelection(),range=document.createRange();
      range.selectNodeContents(document.body);
      selection.removeAllRanges();selection.addRange(range);
      const copied=selection.toString();selection.removeAllRanges();
      const props=[...document.body.querySelectorAll('*')].flatMap(el=>[...el.attributes].map(a=>a.value.startsWith('data:')?'':a.value));
      return {bad:document.querySelectorAll(sel).length,text:[document.title,document.body.innerText,document.body.textContent,copied,...props].join('\n'),
        imgs:[...document.images].map(i=>i.alt), scripts:document.body.querySelectorAll('script').length};
    },privateNodes);
    assert.equal(check.bad,0);
    assert.equal(check.scripts,0,'页面中残留了内嵌代码');
    if(expected!=='public')assert.deepEqual(check.imgs,[]);
    const output=[check.text,await ax(),...logs].join('\n');
    for(const word of forbidden)assert.ok(!output.includes(word),'公开输出含有 '+word);
    assert.ok(check.imgs.length<=1);
    if(expected==='public')await geometry('.cs-public button');
    else await geometry('.cs-curtain button',44);
    return check;
  }
  async function recover(){
    const before=await read();
    assert.ok(before);
    await reload();
    await safe('restore');
    await tap('恢复上次对局','确认恢复');
    assert.equal(await screen(),'host');
    assert.deepEqual(await read(),before);
    return before;
  }
  async function check(expectedLogs=[]){
    await collect();
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    assert.deepEqual(logs,expectedLogs);
    return counts;
  }
  async function close(){
    await check();
    await context.close();
    return counts;
  }
  return {p,context,cdp,b,tap,hit,read,screen,snap,ready,geometry,safe,ax,reload,recover,check,close};
}

export async function openExample(browser,width,height,options={}){
  const a=await open(browser,width,height,options);
  if(await a.p.locator('.cs-landing').count())await a.tap('3D 牌桌');
  await a.p.locator('.ct-demo').waitFor();
  return a;
}

export async function chooseGame(driver,n,script,seed){
  const {p,tap,hit,geometry,read}=driver;
  if(await p.locator('.ct-demo').count())await tap('返回大厅');
  await tap('开始游戏',n+' 人');
  await geometry('.cs-setupFoot button',44);
  await hit(p.locator('.cs-script').filter({hasText:script}));
  await p.getByLabel('发牌种子',{exact:true}).fill(String(seed));
  await geometry('.cs-setupFoot button',44);
  await tap('开始发牌');
  assert.equal(await p.locator('.cs-person').count(),n);
  assert.equal(await read(),null);
  await tap('会话恢复与声音','开启本标签页恢复','开启保存');
  const d=await read();
  assert.equal(d.playerCount,n);
  assert.equal(d.seed,seed);
  return d.game;
}
