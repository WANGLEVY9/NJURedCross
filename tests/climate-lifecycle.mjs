/* global window, document, AudioContext */
// Exercise the real offline bundle. Only the runner observes audio and DOM identity.
import assert from 'node:assert/strict';
import { launch, url, save } from './climate-browser.mjs';

const browser=await launch();
const report=[];
try{
  for(const [width,height] of [[1440,900],[390,844],[740,360]]){
    const phone=width<900;
    const page=await browser.newPage({viewport:{width,height},isMobile:phone,hasTouch:phone,offline:true,
      locale:'zh-CN',reducedMotion:'no-preference'});
    const errors=[];
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('unexpected external request');});
    await page.addInitScript(()=>{
      const Original=AudioContext;
      window.AudioContext=class extends Original{
        constructor(...args){super(...args);window.observedAudio=this;}
      };
    });
    await page.goto(url);
    const button=name=>page.getByRole('button',{name,exact:true});
    const hit=el=>phone?el.tap():el.click();
    const tap=name=>hit(button(name));
    const rain=await page.locator('.cs-rain').elementHandle();
    await tap('开启声音');
    await page.waitForFunction(()=>window.observedAudio?.state==='running');
    await tap('关闭声音');
    await page.waitForFunction(()=>window.observedAudio.state==='suspended');
    await tap('开启声音');
    await page.waitForFunction(()=>window.observedAudio.state==='running');
    for(let i=0;i<3;i++){
      await hit(page.locator('.cs-source'));
      await page.locator('.cs-dialog').waitFor();
      await tap('关闭');
    }
    await tap('减少动态效果');
    await page.locator('.cs-rain').waitFor({state:'hidden'});
    await tap('开启动效');
    await page.locator('.cs-rain').waitFor({state:'visible'});
    const sameRain=await rain.evaluate(canvas=>canvas.isConnected);
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await page.waitForTimeout(250);
    const audioWhileAway=await page.evaluate(()=>window.observedAudio.state);
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(()=>window.observedAudio.state==='running');
    await tap('关闭声音');
    await page.waitForFunction(()=>window.observedAudio.state==='suspended');
    await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});
    await page.waitForTimeout(75);
    const staysMuted=await page.evaluate(()=>window.observedAudio.state==='suspended');
    await tap('开始游戏');
    await tap('开始发牌');
    const board=await page.locator('.cs-page').elementHandle();
    const seats=await page.locator('.cs-person').count();
    const before=await page.evaluate(()=>document.getElementsByTagName('*').length);
    for(let i=0;i<4;i++){
      await tap('会话恢复与声音');
      await page.locator('.cs-dialog').waitFor();
      // Test a queued click delivered to the still-connected board under the dialog.
      await page.locator('.cs-person').first().evaluate(node=>node.click());
      assert.equal(await page.locator('.cs-storage').count(),1);
      await tap('关闭');
    }
    const sameDesk=await board.evaluate(node=>node.isConnected&&!node.inert);
    const after=await page.evaluate(()=>document.getElementsByTagName('*').length);
    await tap('会话恢复与声音');
    await tap('开启本标签页恢复');
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    await page.locator('.cs-curtain').waitFor();
    const privateNodes=await page.locator('.cs-dialog,.cs-page,.cs-person,.cs-private').count();
    const result={width,height,sameRain,audioWhileAway,staysMuted,sameDesk,seats,delta:after-before,privateNodes,errors};
    report.push(result);
    console.log(JSON.stringify(result));
    await page.close();
  }
  save('lifecycle',report);
  for(const row of report){
    assert.deepEqual(row.errors,[]);
    assert.equal(row.sameRain,true);
    assert.equal(row.audioWhileAway,'suspended');
    assert.equal(row.staysMuted,true);
    assert.equal(row.sameDesk,true);
    assert.equal(row.seats,8);
    assert.equal(row.privateNodes,0);
    assert.ok(Math.abs(row.delta)<4);
  }
}finally{await browser.close();}
