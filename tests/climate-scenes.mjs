/* global window, document, getComputedStyle, requestAnimationFrame, MutationObserver */
// The demo must present an old or a new public scene, never a blank stage in between.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import { launch, openExample, save, file, hash, dir } from './climate-browser.mjs';
import { sampleFrame, sceneCount } from '../public/app/games/climate/preview/frame.js';

const report={sha256:hash(file),format:'PNG',everyNthFrame:1,cases:[]};
const digest=bytes=>createHash('sha256').update(PNG.sync.read(bytes).data).digest('hex');
const changes=[...Array(sceneCount).fill(1),...Array(sceneCount).fill(-1)];
const directions=step=>step===1?'下一幕':'上一幕';
const frames=list=>list.filter((v,i)=>!i||list[i-1]!==v);

async function exercise(browser,kind,w,h,n){
  const a=await openExample(browser,w,h,{reducedMotion:'no-preference'});
  const {p,tap,ready,cdp,b,safe}=a;
  const test={kind,w,h,n,stills:[],sequence:[]};
  const pending=[];
  const onFrame=({sessionId,data})=>{
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    pending.push(Buffer.from(data,'base64'));
  };
  try{
    await ready();
    for(let i=0;i<Math.abs(n-8);i++)await tap(n>8?'增加人数':'减少人数');
    // Finish the +/- button's pressed-state transition before recording the
    // first reference. Do not pause or disable animations during scene changes.
    await p.locator('.ct-counter').evaluate(async el=>{
      await Promise.all(el.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})));
    });
    await ready();
    assert.equal(await p.locator('.ct-stage').getAttribute('data-render'),kind);
    await p.evaluate(()=>{
      const get=s=>document.querySelector(s);
      const fixed=['.ct-demo','.ct-stage','canvas.ct-surface','.ct-order','.ct-controls','.ct-angle',...Array.from(document.querySelectorAll('.ct-token'),(_,i)=>'.ct-token[data-number="'+(i+1)+'"]')];
      const nodes=fixed.map(get);
      const pose=()=>['.ct-card','.ct-meter',...fixed.slice(6)].flatMap(s=>{
        const {x,y,width,height}=get(s).getBoundingClientRect();
        return [x,y,width,height];
      });
      const start=pose(),runner=window.demoAudit={frames:0,interruptions:0,replaced:0,maxDrift:0,mutations:0};
      const fail=()=>nodes.some((el,i)=>!el.isConnected||get(fixed[i])!==el);
      const observer=new MutationObserver(()=>{
        runner.mutations++;
        if(fail())runner.replaced++;
      });
      observer.observe(get('.cs-app'),{childList:true,attributes:true,subtree:true});
      function read(){
        if(runner.stop){observer.disconnect();return;}
        runner.frames++;
        if(fail()||!get('.ct-core')||get('.ct-stage').dataset.render==='loading'||
           ['.ct-order','.ct-core','.ct-surface'].some(s=>getComputedStyle(get(s)).visibility!=='visible'||!get(s).offsetWidth)){
          runner.interruptions++;
        }else{
          const current=pose();
          runner.maxDrift=Math.max(runner.maxDrift,...start.map((v,i)=>Math.abs(v-current[i])));
        }
        requestAnimationFrame(read);
      }
      read();
    });
    let scene=2;
    const verify=async()=>{
      await p.waitForFunction(index=>document.querySelector('.ct-controls span')?.textContent.startsWith(index+' /'),scene+1);
      await ready();
      const f=sampleFrame(n,scene);
      assert.equal(await p.locator('.ct-reading strong').innerText(),f.resilience+' / 4');
      assert.equal(await p.locator('.ct-departed').count(),f.left?.length||0);
      assert.equal(await p.locator('.ct-card img').count(),f.weather?1:0);
    };
    cdp.on('Page.screencastFrame',onFrame);
    await cdp.send('Page.startScreencast',{format:'png',everyNthFrame:1});
    for(const step of [0,...changes]){
      if(step)await b(directions(step)).evaluate(el=>el.click());
      scene=(scene+step+sceneCount)%sceneCount;
      await verify();
      await p.waitForTimeout(80);
      const image=digest(await p.screenshot());
      test.stills.push({scene:scene+1,image});
    }
    await cdp.send('Page.stopScreencast');
    cdp.off('Page.screencastFrame',onFrame);
    for(const [i,bytes] of pending.entries()){
      const image=digest(bytes);
      const match=test.stills.find(s=>s.image===image);
      if(!match)fs.writeFileSync(path.join(dir,'切幕异常-'+kind+'-'+w+'-'+i+'.png'),bytes);
      test.sequence.push(match?.scene??null);
    }
    // Include bursts that cross the night/day boundary several times in one task.
    const burst=[...Array(16).fill(1),-1,-1,-1,-1,-1,-1,1,1,-1,1,1];
    for(const list of [burst,burst.map(x=>-x)]){
      await p.evaluate(actions=>{
        for(const name of actions)document.querySelector('button[aria-label="'+name+'"]').click();
      },list.map(directions));
      scene=(scene+list.reduce((a,v)=>a+v,0)+sceneCount*list.length)%sceneCount;
      await verify();
    }
    test.rapidClicks=burst.length*2;
    for(const step of [-1,1]){
      const name=directions(step);
      await tap(name);
      scene=(scene+step+sceneCount)%sceneCount;
      await verify();
      await b(name).focus();
      await p.keyboard.press('Enter');
      scene=(scene+step+sceneCount)%sceneCount;
      await verify();
      assert.ok(await b(name).evaluate(el=>document.activeElement===el));
    }
    await safe('public');
    test.observed=await p.evaluate(()=>{window.demoAudit.stop=true;return window.demoAudit;});
    // Navigation while a replacement image is decoding must not restore the public screen.
    await p.evaluate(()=>{
      document.querySelector('[aria-label="下一幕"]').click();
      document.querySelector('.ct-footInner .cs-gold').click();
    });
    await ready();await safe('cover');
    assert.equal(await p.locator('canvas,.ct-token,.ct-core').count(),0);
    test.audit=await a.close();
    report.cases.push(test);
    console.log(kind,w,h,n,test.sequence.length,test.observed.frames,test.observed.interruptions,test.observed.maxDrift,test.sequence.join(','));
    assert.equal(test.observed.interruptions,0);
    assert.equal(test.observed.replaced,0);
    assert.ok(test.observed.maxDrift<=.0625);
    assert.ok(test.sequence.every(Boolean),'unmatched intermediate frame');
    assert.deepEqual(frames(test.sequence),test.stills.map(t=>t.scene));
  }catch(error){await a.snap('切幕检查-'+kind+'-'+w).catch(()=>{});throw error;}
}

for(const kind of ['webgl','software']){
  if(process.argv[2]&&process.argv[2]!==kind)continue;
  const browser=await launch(kind==='software'?['--disable-webgl','--disable-gpu']:[]);
  report.browser=browser.version();
  try{
    for(const args of [[1280,744,8],[667,320,13],[390,844,5]])await exercise(browser,kind,...args);
  }finally{save('scenes',report);await browser.close();}
}
