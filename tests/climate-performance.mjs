/* global document, requestAnimationFrame */
// Repeated local measurements. No timing target is assumed for other hardware.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { file, hash, launch, save } from './climate-browser.mjs';

const browser=await launch();
const report={browser:browser.version(),sha256:hash(file),bytes:fs.statSync(file).size,runs:[]};
const reference=process.env.CLIMATE_COMPARE;
if(reference)report.reference={sha256:hash(reference),bytes:fs.statSync(reference).size};
const median=list=>list.slice().sort((a,b)=>a-b)[Math.floor(list.length/2)];
const rounded=n=>Math.round(n*10)/10;
try{
  for(const [width,height] of [[1440,900],[667,320],[390,844]]){
    for(const mode of ['no-preference','reduce']){
      const results=[];
      for(let round=0;round<3;round++){
        const input=reference?[file,reference]:[file];
        for(const src of round%2?input.reverse():input){
          const ctx=await browser.newContext({viewport:{width,height},offline:true,isMobile:width<1000,hasTouch:width<1000,
            reducedMotion:mode,locale:'zh-CN'});
          const p=await ctx.newPage();
          const issues=[];
          p.on('pageerror',e=>issues.push(e.message.slice(0,120)));
          p.on('request',r=>{if(/^https?:/.test(r.url()))issues.push('external request');});
          await p.goto(pathToFileURL(src).href);
          const metrics=await p.evaluate(async()=>{
            const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve));
            const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
            const button=name=>[...document.querySelectorAll('button')].find(b=>!b.closest('[inert]')&&(b.getAttribute('aria-label')||b.textContent).trim()===name);
            const pick=name=>{
              const control=button(name);
              if(!control||control.disabled)throw Error('Missing '+name);
              control.click();
            };
            await document.fonts.ready;
            await raf();await raf();await wait(170);
            for(let i=0;i<20&&!performance.getEntriesByName('first-contentful-paint').length;i++)await wait(40);
            const nav=performance.getEntriesByType('navigation')[0];
            const fcp=performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
            const canvas=document.querySelector('.cs-rain');
            const rain=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data.some(x=>x!==0);
            const calls=[],turns=[];
            const measure=async(name,kind)=>{
              const start=performance.now();
              pick(name);
              const script=performance.now()-start;
              await raf();await raf();
              const elapsed=performance.now()-start;
              if(kind==='cover'&&document.querySelector('.cs-person,.cs-print,.cs-private,.cs-entry'))throw Error('private node');
              calls.push({kind,script,elapsed});
              if(kind==='cover')turns.push(elapsed);
            };
            pick('开始游戏');pick('13 人');
            await measure('开始发牌','host');
            await Promise.all([...document.images].map(img=>img.decode()));
            pick('逐人查看身份');pick('开始传递');
            for(let i=1;i<=13;i++){
              await measure('我是 '+i+' 号，查看身份','flip');
              await document.querySelector('.cs-privateArt img').decode();
              await measure(i===13?'盖牌并交还协调员':'盖牌，交给下一位','cover');
            }
            if(sessionStorage.getItem('climate.session.v1')!==null)throw Error('implicit save');
            return {rain,fcp,load:nav.loadEventEnd,turns,calls,remainingImages:document.images.length,canvas:document.querySelectorAll('canvas').length};
          });
          assert.deepEqual(issues,[]);
          assert.equal(metrics.rain,mode==='no-preference');
          assert.equal(metrics.canvas,0);assert.equal(metrics.remainingImages,0);
          results.push({version:src===file?'current':'reference',load:rounded(metrics.load),fcp:metrics.fcp??null,
            rain:metrics.rain,flipCount:metrics.turns.length,hostToSecondFrame:rounded(metrics.calls[0].elapsed),
            concealMedian:rounded(median(metrics.turns)),concealMax:rounded(Math.max(...metrics.turns)),
            medianScript:rounded(median(metrics.calls.map(c=>c.script)))});
          await ctx.close();
        }
      }
      report.runs.push({width,height,mode,results});
      const current=results.filter(r=>r.version==='current');
      console.log('PASS',width,mode,'load',median(current.map(r=>r.load)),'conceal',median(current.map(r=>r.concealMedian)));
    }
  }
  save('performance',report);
}finally{await browser.close();}
