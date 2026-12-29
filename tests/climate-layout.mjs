/* global getComputedStyle, requestAnimationFrame */
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { open, launch, save, hash, file, key, chooseGame } from './climate-browser.mjs';
import { WEATHER } from '../public/app/games/climate/data.js';

const views=[
 [667,320],[568,320],[844,390],[320,568],[360,640],[390,844],[414,896],
 [640,360],[667,375],[720,320],[812,375],[932,430],
 [1024,768],[1280,720],[1366,768],[1440,900],[1920,1080],
 [667,320,44,21,0],[844,390,47,21,0],[390,844,0,34,47],
];
const browser=await launch();
const report={sha256:hash(file),browser:browser.version(),views:[]};

async function weatherDialogs(){
  // A separate display fixture. The replay suite uses the unmodified seeded deck.
  const a=await open(browser,667,320);
  const {p,b,tap,geometry,read,snap,ready}=a;
  const checks=[];
  try{
    await chooseGame(a,13,'断电之夜',9);
    for(const name of ['已完成互认',...Array(4).fill('跳过本步'),'结束首夜','进入第一日'])await b(name).press('Enter');
    const saved=await p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key);
    for(const w of Object.values(WEATHER)){
      const weather=saved.data.game.weather;
      assert.ok(weather.deck.includes(w.id));
      weather.deck=[w.id,...weather.deck.filter(id=>id!==w.id)];
      await p.evaluate(([k,v])=>sessionStorage.setItem(k,JSON.stringify(v)),[key,saved]);
      await a.recover();
      await tap('翻天气');
      await ready();
      assert.equal((await read()).game.weather.current,w.id);
      assert.equal(await p.locator('.cs-reveal .cs-print img').getAttribute('alt'),w.name);
      assert.equal(await p.locator('.cs-reveal .cs-prose p').first().innerText(),w.effect);
      for(const [width,height] of [[568,320],[667,320],[844,390]]){
        await p.setViewportSize({width,height});
        await ready();
        await geometry('.cs-reveal>.cs-btn,.cs-reveal .cs-enlarge',44);
        await geometry('.cs-dialog>.cs-tool');
        const overflow=await p.locator('.cs-reveal>.cs-leaf').evaluate(el=>({
          x:el.scrollWidth-el.clientWidth,y:el.scrollHeight-el.clientHeight,
          last:el.querySelector('p:last-child').getBoundingClientRect().bottom-el.getBoundingClientRect().bottom
        }));
        assert.ok(overflow.x<=1&&overflow.y<=1&&overflow.last<=1,JSON.stringify({width,height,card:w.id,overflow}));
        checks.push({width,height,card:w.id,overflow});
        if(width===568&&['heatwave','coldwave','thunderstorm'].includes(w.id))await snap('568x320-'+w.name);
      }
      await tap('进入讨论');
      assert.equal(await p.locator('.cs-reveal').count(),0);
    }
    await tap('会话恢复与声音','关闭并清除记录','确认清除');
    assert.equal(await read(),null);
    report.weather={checks,audit:await a.close()};
    console.log('PASS weather dialogs',checks.length);
  }catch(e){await snap('天气卡排版异常').catch(()=>{});throw e;}
}

async function scroll(a,mobile){
  const {p,cdp}=a;
  const scene=p.locator('.cs-scene');
  const {x,y,width,height}=await scene.boundingBox();
  const point={x:x+width*.47,y:y+height*.85};
  if(mobile){
    const touch=(type,dy)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:point.x,y:point.y-dy}]});
    await touch('touchStart',0);
    for(let i=1;i<=8;i++){
      await touch('touchMove',height*.65*i/8);
      await delay(12);
    }
    await touch('touchEnd',0);
  }else{
    await p.mouse.move(point.x,point.y);
    await p.mouse.wheel(0,height*.6);
  }
  // A tap during kinetic scrolling only stops the scroll. Wait for the
  // real scroll position to settle, including when the GPU is busy.
  return scene.evaluate(async el=>{
    const started=performance.now();
    let last=el.scrollTop,still=0;
    while(performance.now()-started<3500){
      await new Promise(resolve=>requestAnimationFrame(resolve));
      const current=el.scrollTop;
      still=current===last&&current>0?still+1:0;
      if(still>=5&&performance.now()-started>=180)return current;
      last=current;
    }
    throw Error('开局设置滚动未稳定');
  });
}
const artHash=async(p,selector,background=false)=>p.locator(selector).evaluate(async(el,bg)=>{
  const src=bg?getComputedStyle(el).backgroundImage.split('"')[1]:el.src;
  const bytes=Uint8Array.from(atob(src.split(',')[1]),c=>c.charCodeAt(0));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
},background);

try{
  for (const [width,height,side=0,bottom=0,top=0] of views){
    const id=width+'x'+height+(bottom?'-安全区':'');
    if(process.argv.length>2&&!process.argv.slice(2).includes(id))continue;
    const mobile=width<1000;
    const a=await open(browser,width,height);
    const {p,cdp,tap,hit,geometry,ready,snap,read,safe}=a;
    const scene=p.locator('.cs-scene');
    const selected=['667x320','568x320','390x844','1440x900','667x320-安全区'].includes(id);
    const proof=async label=>{if(selected)await snap(id+'-'+label);};
    try{
      if(bottom)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:side,right:side,bottom,top}});
      if(await p.locator('.ct-demo').count())await tap('返回大厅');
      await ready();await geometry('.cs-start,.cs-quick button,.cs-lobbyTools button');
      await geometry('.ct-open',44);
      const bounds=await p.locator('.cs-lobbyTools').boundingBox();
      assert.ok(bounds.y>=top&&bounds.x+bounds.width<=width-side);
      await proof('天文台');
      if(id==='1440x900'){
        const rain=await artHash(p,'.cs-photo',true);
        assert.equal(rain,hash('public/assets/climate/observatory.png'));
        await tap('天气图鉴');await ready();
        assert.equal(await p.locator('.cs-collection img').count(),8);
        const lightning=await artHash(p,'.cs-collect img[alt="雷电黄色预警"]');
        assert.equal(lightning,hash('public/assets/climate/thunderstorm.png'));
        await tap('雷电黄色预警','放大原卡');await proof('指定原卡');await tap('收起原卡','关闭','角色图鉴');await ready();
        assert.equal(await p.locator('.cs-collect img').count(),24);
        report.art={rain,lightning,roles:24,weather:8};
        await tap('返回大厅');
      }
      await tap('开始游戏');
      await geometry('.cs-barTools button,.cs-tabs button,.cs-setupFoot button');
      await tap('5 人');
      const [five]=await geometry('.cs-setupFoot button',44);
      await tap('13 人');
      const [deal]=await geometry('.cs-setupFoot button',44);
      assert.equal(five.y,deal.y);
      assert.ok(deal.x>=side && deal.x+deal.w<=width-side+1 && deal.y+deal.h<=height-bottom+1);
      await proof('开局首屏');
      const sizes=await scene.evaluate(el=>[el.clientHeight,el.scrollHeight]);
      let moved=0;
      if(sizes[1]>sizes[0]+2){
        moved=await scroll(a,mobile);
        assert.ok(moved>0,'滑动未生效');
        const [during]=await geometry('.cs-setupFoot button',44);
        assert.equal(during.y,deal.y);
      }
      await hit(p.locator('.cs-script').nth(1));
      assert.equal(await p.locator('.cs-script').nth(1).getAttribute('aria-pressed'),'true');
      await hit(p.locator('.cs-setup summary'));
      const input=p.getByLabel('发牌种子');
      await input.fill('9');
      await scene.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      await delay(80);
      const [after]=await geometry('.cs-setupFoot button',44);
      assert.equal(after.y,deal.y);
      if(mobile&&width<=850)await geometry('.cs-field input,.cs-field button,.cs-check input');
      await proof('滚动末尾');
      await tap('开始发牌');
      assert.equal(await p.locator('.cs-person').count(),13);
      await geometry('.cs-passCards,.cs-nightFoot button,.cs-barTools button,.cs-tabs button');
      await tap('会话恢复与声音','开启本标签页恢复','开启保存');
      const record=await read();
      assert.equal(record.game.scriptId,'blackout');assert.equal(record.game.seed,9);
      await tap('逐人查看身份','开始传递');
      await safe('handoff');
      await tap('我是 1 号，查看身份');
      await geometry('.cs-privateFoot button',44);
      await tap('盖牌，交给下一位');
      await safe('handoff');
      await tap('暂停并交还协调员','已停止共享，返回主持');
      await tap('遮屏');await safe('cover');await tap('确认公开展示');await safe('public');
      await tap('结束展示并遮屏','收回设备，返回主持页','已停止共享，返回主持');
      if(await p.locator('.ct-mobileSwap').isVisible())await tap('3D 私桌');
      for(let i=0;i<3&&await p.locator('.cs-finale').count()===0;i++){
        await hit(p.locator('.cs-person.leader:not(.is-out)').first());
        await tap('设为离队','确认');
      }
      if(await p.locator('.ct-mobileBar').isVisible())await tap('返回流程');
      await tap('终局展示');await safe('cover');
      await tap('公开全部身份','确认揭晓');await ready();
      await geometry('.cs-public button',44);
      assert.equal(await p.locator('.cs-finalSeat').count(),13);
      const details=await p.locator('.cs-publicBody').evaluate(el=>{
        const info={scroll:el.scrollHeight,visible:el.clientHeight,width:el.clientWidth,content:el.scrollWidth};
        el.scrollTop=el.scrollHeight;
        const last=el.querySelector('.cs-finalSeat:last-child span').getBoundingClientRect();
        const btn=el.nextElementSibling.getBoundingClientRect();
        return {...info,lastBottom:last.bottom,buttonTop:btn.top,lastTop:last.top,bodyTop:el.getBoundingClientRect().top};
      });
      assert.ok(details.content<=details.width+1&&details.lastTop>=details.bodyTop&&details.lastBottom<details.buttonTop,JSON.stringify(details));
      await proof('揭晓末席');
      await tap('结束展示并遮屏');await safe('cover');
      const audit=await a.close();
      report.views.push({id,width,height,side,bottom,top,deal,scroller:sizes,moved,input:mobile?'touch':'mouse',details,audit});
      console.log('PASS',id,'scroll',moved,'reveal',details.visible,details.scroll);
    }catch(e){
      await snap(id+'-屏幕异常').catch(()=>{});
      console.error('Failed',id,e.message.slice(0,300));throw e;
    }
  }
  if(process.argv.length===2||process.argv.slice(2).includes('weather'))await weatherDialogs();
  assert.ok(report.views.length>0||report.weather);
}finally{await browser.close();save('layout',report);}
