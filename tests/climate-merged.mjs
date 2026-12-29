/* global window, MouseEvent */
// The actual offline lobby, the no-deal example and a live table must coexist in one tab.
import assert from 'node:assert/strict';
import { launch, open, file, url, hash, save } from './climate-browser.mjs';

const browser=await launch();
const report={sha256:hash(file),browser:browser.version(),cases:[]};
async function check(w,h,n,scale=1){
  const a=await open(browser,w,h,{deviceScaleFactor:scale,reducedMotion:'no-preference'});
  const {p,tap,read,ready,safe,b,geometry,snap}=a;
  const count=sel=>p.locator(sel).count();
  const checkTable=async (selector,seats)=>{
    await ready();
    assert.equal(await count('.ct-stage[data-render="webgl"]'),1);
    assert.equal(await count(selector),seats);
    assert.ok(Number(await p.locator('.ct-surface').getAttribute('data-triangles'))>32000);
  };
  try{
    await ready();
    assert.equal(await count('.cs-landing'),1);
    assert.equal(await count('.ct-stage,.ct-shield'),0);
    await geometry('.cs-start,.ct-open',44);
    await tap('开始游戏',n+' 人');
    const seed=p.getByLabel('发牌种子',{exact:true});
    await seed.fill('245');
    await tap('返回大厅','3D 牌桌');
    await checkTable('.ct-token',n);await safe('public');
    assert.ok(await p.getByText('公开示例',{exact:true}).isVisible());
    assert.equal(await read(),null);
    await tap(n===5?'增加人数':'减少人数','下一幕');
    await ready();await tap('私桌试玩');await safe('cover');
    const next=n===5?6:12;
    const stale=await b('已停止共享，进入 '+next+' 人私桌').elementHandle();
    await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
    await stale.evaluate(button=>button.click());await stale.dispose();
    await safe('cover');
    assert.equal(await count('canvas,.ct-shield,.ct-core'),0);
    await tap('返回公开示例');await checkTable('.ct-token',next);
    await tap('返回大厅','开始游戏');
    assert.equal(await seed.inputValue(),'245');
    assert.equal(await b(n+' 人').getAttribute('aria-pressed'),'true');
    await tap('返回大厅','3D 牌桌',n===5?'增加人数':'减少人数','私桌试玩','自选剧本和种子');
    assert.equal(await b(next+' 人').getAttribute('aria-pressed'),'true');
    assert.equal(await seed.inputValue(),'245');
    assert.equal(await read(),null);
    await tap(n+' 人','开始发牌','会话恢复与声音','开启本标签页恢复','开启保存');
    const record=await read();
    assert.equal(record.playerCount,n);assert.equal(record.seed,245);
    const mobile=await b('3D 私桌').isVisible();
    if(mobile)await tap('3D 私桌');
    await checkTable('.ct-shield',n);
    await tap('切换牌桌视角',mobile?'私桌遮屏':'遮屏');await safe('cover');
    await tap('确认公开展示');await checkTable('.ct-token',n);await safe('public');
    assert.equal(await count('.ct-demo,.ct-counter,.ct-private,.ct-controls,.ct-shield,.ct-model'),0);
    assert.equal(await p.locator('.ct-angle').innerText(),'斜视');
    assert.equal(await p.locator('.ct-title small').innerText(),'公开牌桌');
    await tap('结束展示并遮屏','收回设备，返回主持页','已停止共享，返回主持');
    if(mobile){
      await tap('返回流程');
      // Two successive controls occupy the same part of the phone. A double tap must
      // not activate the newly exposed navigation button. Then make a distinct tap.
      await b('返回大厅').evaluate(el=>el.dispatchEvent(new MouseEvent('click',{detail:2,bubbles:true})));
      assert.equal(await b('3D 私桌').count(),1);
      assert.deepEqual(await read(),record);
      await p.waitForTimeout(550);
    }
    await tap('返回大厅');
    assert.equal(await count('.ct-open'),0);
    await tap('继续主持');
    assert.deepEqual(await read(),record);
    await a.reload();await safe('restore');
    assert.equal(await count('.ct-stage,.cs-landing,.ct-open'),0);
    await tap('恢复上次对局','确认恢复');
    assert.deepEqual(await read(),record);
    if(mobile)await tap('3D 私桌');
    await checkTable('.ct-shield',n);
    assert.equal(p.url(),url);assert.equal(a.context.pages().length,1);
    const audit=await a.close();
    report.cases.push({w,h,n,scale,mobile,exampleSeats:next,restored:true,sameTab:true,audit});
    console.log('PASS',w,h,n,'example, gate, setup, host, live public, resume');
  }catch(e){await snap('入口异常-'+w).catch(()=>{});throw e;}
}

try{
  for(const view of [[1280,744,5],[1536,893,13,1.25],[390,844,13],[667,320,5],[320,568,13]])await check(...view);
}finally{
  save('merged',report);await browser.close();
}
