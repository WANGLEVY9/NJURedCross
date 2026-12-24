// Optional CLIMATE_COMPARE points to the pre-change offline file. Isolated, synthetic sessions only.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { ROLES } from '../public/app/games/climate/data.js';
import { launch, open, save, hash, file, key, url } from './climate-browser.mjs';

const reference=process.env.CLIMATE_COMPARE||file;
const browser=await launch();
const report={sha256:hash(file),reference:hash(reference),browser:browser.version(),cases:[]};
async function previousSession(n){
  const context=await browser.newContext({offline:true,viewport:{width:390,height:844},locale:'zh-CN',isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  try{
    const page=await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(pathToFileURL(reference).href);
    if(await page.locator('.ct-demo').count()){
      const home=page.getByRole('button',{name:'返回大厅',exact:true});
      if(await home.count())await home.tap();
      else for(const name of ['私桌试玩','自选剧本和种子'])await page.getByRole('button',{name,exact:true}).tap();
    }
    for(const name of ['开始游戏',n+' 人','开始发牌','会话恢复与声音','开启本标签页恢复','开启保存',
      '逐人查看身份','开始传递','我是 1 号，查看身份','盖牌，交给下一位','我是 2 号，查看身份']){
      await page.getByRole('button',{name,exact:true}).tap();
    }
    const record=await page.evaluate(k=>sessionStorage.getItem(k),key);
    assert.equal(JSON.parse(record).data.progress.dealtSeats,1);
    return record;
  }finally{await context.close();}
}

try{
  for(const n of [5,13]){
    const record=await previousSession(n);
    const a=await open(browser,390,844);
    const {p,snap,geometry,safe,screen,tap,read}=a;
    const orientations=[];
    async function resize(width,height,stage){
      const before=await read();
      await p.setViewportSize({width,height});
      await a.ready();
      assert.equal(await screen(),stage);
      assert.deepEqual(await read(),before);
      orientations.push({width,height,stage});
    }
    try{
      // Copy just the generated test fixture. This does not assume different file URLs share a storage area.
      assert.equal(p.url(),url);
      await p.evaluate(([k,v])=>sessionStorage.setItem(k,v),[key,record]);
      await a.reload();
      await safe('restore');
      await resize(667,320,'restore');
      await safe('restore');
      await snap(n+'人-旧记录手动恢复');
      await tap('恢复上次对局','确认恢复');
      const before=JSON.parse(record).data;
      assert.deepEqual(await read(),before);
      await geometry('.cs-passCards,.cs-nightFoot button');
      await tap('继续看牌 · 2 号','开始传递');
      await safe('handoff');
      await snap(n+'人-二号交接');
      await resize(320,568,'handoff');
      await safe('handoff');
      await tap('我是 2 号，查看身份');
      await resize(568,320,'identity');
      await geometry('.cs-privateFoot button',44);
      assert.equal(await p.locator('.cs-privateArt img').getAttribute('alt'),ROLES[before.game.players[1].displayRole].name);
      await tap('盖牌，交给下一位');
      await safe('handoff');
      await resize(390,844,'handoff');
      await safe('handoff');
      assert.equal((await read()).progress.dealtSeats,2);
      await snap(n+'人-翻转后三号交接');
      await tap('暂停并交还协调员','已停止共享，返回主持');
      await resize(844,390,'host');
      await geometry('.cs-passCards,.cs-nightFoot button');
      await tap('遮屏','确认公开展示');
      await safe('public');
      await resize(360,640,'public');
      await safe('public');
      await tap('结束展示并遮屏');
      await resize(667,320,'cover');
      await safe('cover');
      await tap('收回设备，返回主持页','已停止共享，返回主持');
      assert.deepEqual((await read()).game,before.game);
      await tap('会话恢复与声音','关闭并清除记录','确认清除');
      assert.equal(await read(),null);
      report.cases.push({n,orientations,continuedSeat:2,cleared:true,audit:await a.close()});
      console.log('PASS',n,'resume seat 2 and rotate',orientations.length);
    }catch(e){await snap(n+'人-旋转异常').catch(()=>{});throw e;}
  }
  save('continuity',report);
}finally{await browser.close();}
