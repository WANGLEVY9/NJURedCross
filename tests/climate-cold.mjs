/* global window, document, MutationObserver */
// Hold the embedded textures in the browser to reproduce a slow first projection.
// This affects only the test tab. All public scene changes still use real buttons.
import { open, launch, save, file, hash } from './climate-browser.mjs';
import assert from 'node:assert/strict';

const browser=await launch(), report={sha256:hash(file),browser:browser.version(),cases:[]};
async function testDelay(action){
  const a=await open(browser,667,320);
  const {p,tap,safe,ready}=a;
  await p.evaluate(()=>{
    const bitmap=window.createImageBitmap.bind(window);
    const signal=new Promise(r=>{window.unblock=r;});
    window.decodes=0;window.published=0;
    window.createImageBitmap=async(...args)=>{
      window.decodes++;
      await signal;
      return bitmap(...args);
    };
    new MutationObserver(()=>{if(document.querySelector('.ct-public'))window.published++;})
      .observe(document.querySelector('main'),{subtree:true,childList:true});
  });
  await tap('开始游戏','开始发牌');
  await p.waitForFunction(()=>window.decodes>0);
  await tap('遮屏','确认公开展示');await safe('cover');
  if(action==='blur')await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
  if(action==='Escape')await p.keyboard.press('Escape');
  if(action==='host')await tap('收回设备，返回主持页','保持遮屏');
  const decodes=await p.evaluate(()=>{window.unblock();return window.decodes;});
  if(action!=='normal'){
    await p.waitForTimeout(360);await safe('cover');
    assert.equal(await p.evaluate(()=>window.published),0);
    await tap('确认公开展示');
  }
  await p.locator('.ct-public .ct-stage[data-render="webgl"]').waitFor();
  await ready();await safe('public');
  assert.equal(await p.locator('.ct-token').count(),8);
  assert.equal(await p.locator('.ct-private,.ct-host,.ct-demo').count(),0);
  const audit=await a.close();
  report.cases.push({action,decodes,audit});
  console.log('PASS',action,decodes);
}
try{
  for(const action of ['blur','Escape','host','normal'])await testDelay(action);
}finally{save('cold',report);await browser.close();}
