/* global window */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { open, launch, chooseGame, hash, file, save, key, dir } from './climate-browser.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
// Stable rasterization for exact PNG comparisons. Other UI and performance runs use the default renderer.
const args=process.env.CLIMATE_NATIVE_PIXELS==='1'?[]:['--disable-gpu','--disable-webgl'];
const browser=await launch(args);
const report={sha256:hash(file),browser:browser.version(),args,pairs:[],storage:[]};

async function sample(n,seed){
  const a=await open(browser,...(n===5?[360,640]:[667,320]),{reducedMotion:'no-preference'});
  const {p,read,tap,ready,safe,ax,screen,snap,reload}=a;
  const stages={};
  async function capture(label,stage){
    const early=await p.screenshot(),first=digest(early);
    await ready();
    const stable=await p.screenshot(),settled=digest(stable);
    // Keep the actual frames behind each digest for local inspection, even on a failure.
    for(const [id,bytes] of [[first,early],[settled,stable]]){
      fs.writeFileSync(path.join(dir,n+'人-'+label+'-'+id.slice(0,12)+'.png'),bytes);
    }
    // No fades from the private card, even when reduced motion is off.
    assert.equal(first,settled,label+' 首帧与稳定画面不同');
    await safe(stage);
    const text=(await p.locator('body').textContent())+await ax();
    const dom=await p.locator('body').innerHTML();
    stages[label]={image:first,text:digest(text),dom:digest(dom)};
  }
  try{
    const g=await chooseGame(a,n,'第一波预警',seed);
    await p.evaluate(({k,seed})=>{
      const saved=JSON.parse(sessionStorage.getItem(k));
      saved.data.game.log.push({phase:'firstNight',kind:'info',day:0,text:'PRIVATE-CANARY-'+seed});
      saved.data.fnPick.disruptor=seed===1?'s1':'s2';
      saved.data.game.players[0].name='PRIVATE-CANARY-'+seed;
      sessionStorage.setItem(k,JSON.stringify(saved));
    },{k:key,seed});
    await reload();await capture('恢复前','restore');
    await tap('恢复上次对局','确认恢复');
    const switchDesk=await p.locator('.ct-mobileSwap').isVisible();
    if(switchDesk)await tap('3D 私桌');
    await tap('秘密记录与日志');
    assert.match(await p.locator('.cs-history').textContent(),/PRIVATE-CANARY/);
    await p.keyboard.press('Escape');
    if(switchDesk)await tap('返回流程');
    await tap('逐人查看身份','开始传递','我是 1 号，查看身份');
    await ready();
    const privateFace=digest(await p.screenshot());
    await tap('盖牌，交给下一位');await capture('二号交接','handoff');
    assert.equal((await read()).progress.dealtSeats,1);
    await tap('暂停并交还协调员','已停止共享，返回主持','遮屏');
    await capture('遮屏','cover');
    await tap('确认公开展示');await capture('首夜公开','public');
    await p.keyboard.press('Escape');assert.equal(await screen(),'cover');
    await tap('收回设备，返回主持页','已停止共享，返回主持','会话恢复与声音','关闭并清除记录','确认清除');
    assert.equal(await read(),null);
    return {stages,privateFace,role:g.players[0].role,audit:await a.close()};
  }catch(e){await snap('隔离异常').catch(()=>{});throw e;}
}

async function storage(mode){
  const a=await open(browser,667,320);
  const {p,tap,screen,safe,read,reload,snap}=a;
  try{
    if(mode==='denied'){
      await p.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw new DOMException('blocked','SecurityError');}}));
      await reload();
      assert.match(await p.locator('.cs-landing').innerText(),/限制了会话存储/);
    }
    if(await p.locator('.ct-demo').count())await tap('返回大厅');
    await tap('开始游戏','5 人','开始发牌');
    if(mode==='quota')await p.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError');};});
    if(mode!=='default')await tap('会话恢复与声音','开启本标签页恢复','开启保存');
    if(mode==='denied'||mode==='quota')assert.match(await p.locator('.cs-warn').innerText(),/未能保存/);
    if(mode==='clearFailure'){
      const saved=await read();
      await p.evaluate(()=>{
        window.removeOriginal=Storage.prototype.removeItem;
        Storage.prototype.removeItem=()=>{throw new DOMException('blocked','SecurityError');};
      });
      await tap('会话恢复与声音','关闭并清除记录','确认清除');
      assert.match(await p.locator('.cs-warn').innerText(),/无法清除/);
      assert.deepEqual(await read(),saved);
      await p.evaluate(()=>{Storage.prototype.removeItem=window.removeOriginal;});
      await tap('会话恢复与声音','关闭并清除记录','确认清除');
      assert.equal(await read(),null);
    }
    await tap('逐人查看身份','开始传递','我是 1 号，查看身份','盖牌，交给下一位');
    await safe('handoff');
    await tap('暂停并交还协调员','已停止共享，返回主持','暂存','暂存并遮屏');
    await safe('cover');await tap('收回设备，返回主持页','已停止共享，返回主持');
    assert.equal(await a.b('继续看牌 · 2 号').count(),1);
    if(mode!=='denied')assert.equal(await read(),null);
    await reload();
    if(await p.locator('.ct-demo').count())await tap('返回大厅');
    assert.equal(await screen(),'host');
    assert.equal(await a.b('开始游戏').count(),1);
    report.storage.push({mode,passed:true,audit:await a.close()});
    console.log('PASS',mode);
  }catch(e){await snap('存储异常-'+mode).catch(()=>{});throw e;}
}
try{
  for(const n of [5,13]){
    const first=await sample(n,1),second=await sample(n,2);
    assert.notEqual(first.role,second.role);
    assert.notEqual(first.privateFace,second.privateFace);
    assert.deepEqual(first.stages,second.stages);
    report.pairs.push({n,seeds:[1,2],differentPrivateCards:true,identicalStages:first.stages,audits:[first.audit,second.audit]});
    console.log('PASS',n,'identical public and covered frames');
  }
  for(const mode of ['default','denied','quota','clearFailure'])await storage(mode);
  save('isolation',report);
}finally{await browser.close();}
