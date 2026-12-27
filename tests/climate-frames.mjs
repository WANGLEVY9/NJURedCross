/* global document */
// Record every changed frame delivered by Chromium during the privacy transitions. No overlay,
// CSS injection, input files or page-level recording API. Compare decoded pixels, not PNG bytes.
import { PNG } from 'pngjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { open, launch, chooseGame, file, dir, save, hash, roleNames } from './climate-browser.mjs';

const args=['--disable-gpu','--disable-webgl'];
const browser=await launch(args);
const report={browser:browser.version(),sha256:hash(file),args,format:'PNG',everyNthFrame:1,cases:[]};
const digest=bytes=>createHash('sha256').update(PNG.sync.read(bytes).data).digest('hex');

async function video(n,seed){
  const a=await open(browser,...(n===5?[360,640]:[667,320]),{reducedMotion:'no-preference'});
  const {p,cdp,ready,safe,screen}=a;
  const frames=[],stills=[],checks=[];
  let cause='进入交接';
  const record=({data,sessionId})=>{
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    frames.push({cause,bytes:Buffer.from(data,'base64')});
  };
  const capture=async(name,expected,control=null)=>{
    cause=name;
    if(control){
      // A DOM click avoids long-press highlights. Touch and real focus are tested independently.
      await a.b(control).evaluate(b=>b.click());
    }
    await ready();
    assert.equal(await screen(),expected==='revealed'?'public':expected);
    await p.waitForTimeout(110);
    const bytes=await p.screenshot();
    const image=digest(bytes);
    stills.push({name,expected,image});
    if(name==='主持收回'||name==='结束共享确认'||name.includes('揭晓确认')){
      const text=await a.ax()+await p.locator('body').textContent();
      assert.equal(await p.locator('.cs-dialog').count(),1);
      for(const word of roleNames)assert.ok(!text.includes(word));
    }else if(['cover','handoff','public'].includes(expected))await safe(expected);
    if(expected==='revealed'){
      assert.equal(await p.locator('.cs-endReveal .cs-finalSeat').count(),n);
    }else if(expected!=='host'&&expected!=='identity'){
      const remaining=await p.locator('.ct-private,.cs-person,.cs-entry,.cs-private,.cs-unveil,.ct-shield,.cs-history').count();
      assert.equal(remaining,0);
      checks.push({name,image});
    }
  };
  try{
    await chooseGame(a,n,'第一波预警',seed);
    await a.tap('逐人查看身份','开始传递');
    await ready();
    cdp.on('Page.screencastFrame',record);
    await cdp.send('Page.startScreencast',{format:'png',everyNthFrame:1});
    await capture('一号交接','handoff');
    await capture('一号看牌','identity','我是 1 号，查看身份');
    await capture('二号交接','handoff','盖牌，交给下一位');
    await capture('二号看牌','identity','我是 2 号，查看身份');
    await capture('三号交接','handoff','盖牌，交给下一位');
    await capture('主持收回','handoff','暂停并交还协调员');
    await capture('主持','host','已停止共享，返回主持');
    await capture('投屏前遮屏','cover','遮屏');
    await capture('公开','public','确认公开展示');
    await capture('投屏后遮屏','cover','结束展示并遮屏');
    await capture('结束共享确认','cover','收回设备，返回主持页');
    await capture('返回主持','host','已停止共享，返回主持');
    await capture('再次遮屏','cover','遮屏');
    await cdp.send('Page.stopScreencast');
    cdp.off('Page.screencastFrame',record);
    // Force a terminal state using the built-in host correction, outside the captured sequence.
    // The separate same-seed replay test plays to both victory conditions with no corrections.
    await a.tap('收回设备，返回主持页','已停止共享，返回主持');
    if(await p.locator('.ct-mobileSwap').isVisible())await a.tap('3D 私桌');
    for(let i=0;i<3&&!await p.locator('.cs-finale').count();i++){
      await ready();
      await p.locator('.cs-person.leader:not(.is-out)').first().evaluate(b=>b.click());
      await a.tap('设为离队','确认');
    }
    assert.equal(await p.locator('.cs-finale').count(),1);
    // Both of these views are private. Record the mobile desk explicitly, including its
    // transition to the host panel. Starting after the tap can lose the first reference
    // while Chromium is still presenting that desk to the compositor.
    const mobileDesk=await p.locator('.ct-mobileBar').isVisible();
    await ready();
    await p.screenshot();
    cause=mobileDesk?'终局私桌':'终局主持';
    cdp.on('Page.screencastFrame',record);
    await cdp.send('Page.startScreencast',{format:'png',everyNthFrame:1});
    if(mobileDesk)await capture('终局私桌','host');
    await capture('终局主持','host',mobileDesk?'返回流程':null);
    await capture('终局遮屏','cover','遮屏');
    await capture('仅公开结果','public','确认公开展示');
    await capture('终局收回','cover','结束展示并遮屏');
    await capture('揭晓确认一','cover','公开全部身份');
    await capture('取消揭晓','cover','保持遮屏');
    await capture('揭晓确认二','cover','公开全部身份');
    await capture('确认后揭晓','revealed','确认揭晓');
    await capture('撤下身份','cover','结束展示并遮屏');
    await capture('重新公开结果','public','确认公开展示');
    await capture('最后遮屏','cover','结束展示并遮屏');
    await cdp.send('Page.stopScreencast');
    cdp.off('Page.screencastFrame',record);
    const sequence=frames.map(({cause,bytes},i)=>{
      const image=digest(bytes);
      const ref=stills.find(s=>s.image===image);
      if(!ref)fs.writeFileSync(path.join(dir,'帧复核-'+n+'-'+seed+'-'+i+'.png'),bytes);
      return {index:i,event:cause,matched:ref?.expected||null,image};
    });
    const audit=await a.close();
    const result={n,seed,stills,sequence,audit};
    report.cases.push(result);
    console.log('recorded',n,seed,sequence.length,sequence.map(f=>f.matched||'?'+f.index).join(' '));
    return {checks,privateFace:stills[1].image};
  }catch(error){await a.snap('帧捕获异常').catch(()=>{});throw error;}
}
try{
  for(const n of [5,13]){
    const first=await video(n,1),second=await video(n,2);
    assert.notEqual(first.privateFace,second.privateFace);
    assert.deepEqual(first.checks,second.checks);
  }
  for(const c of report.cases){
    assert.ok(c.sequence.length>=c.stills.length,'insufficient capture');
    assert.ok(c.sequence.every(f=>f.matched),'unmatched raster frame');
    const observed=c.sequence.map(f=>f.image).filter((x,i,all)=>!i||x!==all[i-1]);
    assert.deepEqual(observed,c.stills.map(s=>s.image).filter((x,i,all)=>!i||x!==all[i-1]));
  }
}finally{save('frames',report);await browser.close();}
