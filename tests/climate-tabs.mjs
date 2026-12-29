// A separate local browser with no focus emulation. No debug port, existing profile or synthetic visibility events.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { file, dir, hash, save, url, roleNames } from './climate-browser.mjs';

const exe=process.env.CLIMATE_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
assert.ok(fs.existsSync(exe),'Set CLIMATE_BROWSER to a Chromium or Edge binary');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'climate-tabs-'));
const child=spawn(exe,['--headless=new','--remote-debugging-pipe','--disable-background-networking',
  '--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'about:blank'],
  {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
let sequence=0,buffer='';
const pending=new Map();
const api=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
  const id=++sequence;
  const timeout=setTimeout(()=>{pending.delete(id);reject(Error('No reply to '+method));},12000);
  pending.set(id,{resolve,reject,timeout});
  child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
});
child.stdio[4].setEncoding('utf8');
child.stdio[4].on('data',data=>{
  const parts=(buffer+data).split('\0');
  buffer=parts.pop();
  for(const part of parts){
    const {id,error,result}=JSON.parse(part);
    if(!pending.has(id))continue;
    const task=pending.get(id);pending.delete(id);clearTimeout(task.timeout);
    if(error)task.reject(Error(error.message));else task.resolve(result);
  }
});
const report={sha256:hash(file),cases:[]};
try{
  report.browser=(await api('Browser.getVersion')).product;
  const {targetInfos}=await api('Target.getTargets');
  const {targetId}=targetInfos.find(t=>t.type==='page');
  const {sessionId}=await api('Target.attachToTarget',{targetId,flatten:true});
  const cmd=(method,params)=>api(method,params,sessionId);
  const run=async expression=>{
    const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description?.slice(0,300));
    return r.result.value;
  };
  const waitFor=async expression=>{
    for(let i=0;i<100;i++){
      if(await run(expression).catch(()=>false))return;
      await delay(60);
    }
    throw Error('Timed out '+expression);
  };
  await cmd('Page.enable');
  await cmd('Network.enable');
  await cmd('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await cmd('Emulation.setDeviceMetricsOverride',{width:1200,height:800,deviceScaleFactor:1,mobile:false});
  const {targetId:away}=await api('Target.createTarget',{url:'about:blank',newWindow:false,background:true});
  await api('Target.activateTarget',{targetId});
  const install=async()=>{
    await waitFor("!!document.querySelector('.cs-app')");
    await run(`window.events=[];
      window.screenName=()=>document.querySelector('.cs-app').dataset.screen;
      window.pick=(...names)=>{for(const name of names){
        const b=[...document.querySelectorAll('button')].find(b=>!b.closest('[inert]')&&(b.getAttribute('aria-label')||b.textContent).trim()===name);
        if(!b||b.disabled)throw Error('Missing '+name);
        b.click();
      }};
      window.privateCount=()=>document.querySelectorAll('.cs-roster,.cs-print,.cs-private,.cs-entry,.cs-day,.cs-dialog,.cs-nightFoot,.cs-callPanel,.cs-unveil,.cs-history,select,input').length;
      document.addEventListener('visibilitychange',e=>events.push({trusted:e.isTrusted,hidden:document.hidden,screen:screenName(),privateNodes:privateCount()}));true`);
  };
  const tap=(...names)=>run('pick(...'+JSON.stringify(names)+')');
  const switchTab=async(n,label,screen,photo=false)=>{
    const from=await run('screenName()');
    await run('events.length=0');
    await api('Target.activateTarget',{targetId:away});
    await waitFor("document.hidden&&events.some(e=>e.hidden)");
    assert.equal(await run('screenName()'),screen);
    assert.equal(await run('privateCount()'),0);
    await api('Target.activateTarget',{targetId});
    await waitFor('!document.hidden&&events.some(e=>!e.hidden)');
    const events=await run('events');
    assert.deepEqual(events.map(e=>e.hidden),[true,false]);
    assert.ok(events.every(e=>e.trusted&&e.screen===screen&&e.privateNodes===0));
    const {nodes}=await cmd('Accessibility.getFullAXTree');
    const text=await run('document.body.textContent')+nodes.map(x=>x.name?.value).join(' ');
    for(const word of [...roleNames,'PRIVATE-CANARY'])assert.ok(!text.includes(word));
    if(photo) {
      const {data}=await cmd('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(dir,n+'人-切回-'+label+'.png'),Buffer.from(data,'base64'));
    }
    report.cases.push({n,label,from,events});
    console.log('PASS',n,label,from,screen);
  };
  for(const n of [5,13]){
    await cmd('Page.navigate',{url});
    await install();
    if(await run("!!document.querySelector('.ct-demo')"))await tap('返回大厅');
    if(n===5){
      // Observe the browser's actual audio state across trusted tab switches.
      await cmd('Runtime.evaluate',{userGesture:true,expression:`
        window.AudioContext=class extends AudioContext{
          constructor(...args){super(...args);window.rainAudio=this;}
        };
        pick('开启声音')`});
      await waitFor("rainAudio.state==='running'");
      await api('Target.activateTarget',{targetId:away});
      await waitFor("document.hidden&&rainAudio.state==='suspended'");
      await api('Target.activateTarget',{targetId});
      await waitFor("!document.hidden&&rainAudio.state==='running'");
      await tap('关闭声音');
      await waitFor("rainAudio.state==='suspended'");
      await api('Target.activateTarget',{targetId:away});
      await waitFor('document.hidden');
      await api('Target.activateTarget',{targetId});
      await waitFor('!document.hidden&&document.hasFocus()');
      assert.equal(await run('rainAudio.state'),'suspended');
      assert.ok(await run('events.length===4&&events.every(e=>e.trusted)'));
      report.audio='paused, resumed and remained muted';
      console.log('PASS audio on real tab switches');
    }
    await tap('开始游戏',n+' 人','开始发牌','会话恢复与声音','开启本标签页恢复','开启保存','逐人查看身份','开始传递','我是 1 号，查看身份');
    const shown=await run("document.querySelector('.cs-privateText h2').textContent");
    await switchTab(n,'本人看牌','handoff',true);
    await tap('我是 1 号，查看身份');
    assert.equal(await run("document.querySelector('.cs-privateText h2').textContent"),shown);
    await tap('盖牌，交给下一位','暂停并交还协调员');
    await switchTab(n,'收回确认','handoff');
    await tap('我是 2 号，查看身份');
    await cmd('Page.reload');await waitFor("!!document.querySelector('[data-screen=restore]')");
    await install();await tap('恢复上次对局');
    await switchTab(n,'恢复确认','restore');
    await tap('恢复上次对局','确认恢复','继续看牌 · 2 号','开始传递','我是 2 号，查看身份');
    await switchTab(n,'恢复后翻牌','handoff');
    await tap('暂停并交还协调员','已停止共享，返回主持','秘密记录与日志');
    await switchTab(n,'主持日志','cover',true);
    await tap('确认公开展示');
    await switchTab(n,'公开投屏','cover');
    await tap('收回设备，返回主持页','已停止共享，返回主持');
    // Explicitly test ending a game by host correction, independently of the natural replay pairs.
    for(let i=0;i<3&&!await run("!!document.querySelector('.cs-finale')");i++){
      await run("document.querySelector('.cs-person.leader:not(.is-out)').click()");
      await tap('设为离队','确认');
    }
    await tap('终局展示','公开全部身份');
    await switchTab(n,'揭晓确认','cover');
    await tap('公开全部身份','确认揭晓');
    assert.equal(await run("document.querySelectorAll('.cs-finalSeat').length"),n);
    await switchTab(n,'确认揭晓后','cover',true);
    await tap('确认公开展示');
    assert.equal(await run("document.querySelectorAll('.cs-finalSeat').length"),0);
    await run(`const k='climate.session.v1';const saved=JSON.parse(sessionStorage.getItem(k));
      saved.data.progress.first=1000;saved.data.game.log.push({text:'PRIVATE-CANARY'});sessionStorage.setItem(k,JSON.stringify(saved));`);
    await cmd('Page.reload');await waitFor("!!document.querySelector('[data-screen=restore]')");
    await install();await tap('恢复上次对局','确认恢复');
    assert.equal(await run('screenName()'),'restore');
    const text=await run('document.body.textContent');
    assert.match(text,/记录已损坏/);assert.doesNotMatch(text,/PRIVATE-CANARY/);
    await tap('清除恢复记录','确认清除');
    assert.equal(await run("sessionStorage.getItem('climate.session.v1')"),null);
    if(n===5){await cmd('Page.navigate',{url:'about:blank'});await waitFor("location.href==='about:blank'");}
  }
  assert.equal(report.cases.length,16);
  save('tabs',report);
}finally{
  if(child.exitCode===null){
    const exited=once(child,'exit');
    await api('Browser.close').catch(()=>child.kill());
    await exited;
  }
  if(path.dirname(profile)===path.resolve(os.tmpdir())&&/^climate-tabs-[A-Za-z0-9]{6}$/.test(path.basename(profile))){
    fs.rmSync(profile,{recursive:true,force:true,maxRetries:4});
  }
}
