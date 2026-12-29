/* global document, innerWidth, innerHeight */
// Exercise the table through the regular lobby or its direct example entry.
import assert from 'node:assert/strict';
import path from 'node:path';
import { file, hash, launch, openExample, save } from './climate-browser.mjs';
import { sampleFrame, sceneCount } from '../public/app/games/climate/preview/frame.js';
import { ROLES } from '../public/app/games/climate/data.js';

const browser=await launch();
const report={file:path.basename(file),sha256:hash(file),browser:browser.version(),layouts:[],flows:[]};
const views=[[667,320],[568,320],[390,844],[320,568],[360,640],[844,390],[1024,768],[1280,720],[1440,900],
 [1920,1080],[768,1024],[1366,768],[667,320,44,21,0],[390,844,0,34,47],[844,390,47,21,0]];
const viewName=([w,h,,b])=>w+'x'+h+(b?'-safe':'');
const visible=async p=>p.locator('.ct-mobileSwap').isVisible();
const stage=async a=>{if(await visible(a.p))await a.tap('3D 私桌');await a.ready();};
const leave=async a=>{if(await a.p.locator('.ct-mobileBar').isVisible())await a.tap('返回流程');};
async function seats(a,n){
  const {p,tap}=a;
  const shown=Number((await p.locator('.ct-counter b').innerText()).split(' ')[0]);
  for(let i=0;i<Math.abs(n-shown);i++)await tap(n>shown?'增加人数':'减少人数');
  await a.ready();
}
async function inspect(a,n,privateDesk){
  const {p}=a;
  const out=await p.evaluate(({n,privateDesk})=>{
    const q=s=>[...document.querySelectorAll(s)];
    const table=q('.ct-stage')[0].getBoundingClientRect();
    const pieces=q(privateDesk?'.ct-shield':'.ct-token');
    const rects=pieces.map(el=>el.getBoundingClientRect());
    const center=q(privateDesk?'.ct-privateCore':'.ct-card,.ct-when,.ct-data h2,.ct-instrument,.ct-result').map(el=>el.getBoundingClientRect());
    const errors=[];
    const scene=q('.ct-stage')[0],canvas=scene.querySelector('canvas.ct-surface');
    if(scene.dataset.render!=='webgl'||!(Number(canvas?.dataset.triangles)>32000)||!(Number(canvas?.dataset.lens)>0)){
      errors.push(['webgl',scene.dataset.render,canvas?.dataset.triangles]);
    }
    const overlap=(a,b)=>Math.min(Math.min(a.right,b.right)-Math.max(a.left,b.left),Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
    const inside=r=>r.x>=-.5&&r.y>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5;
    if(pieces.length!==n)errors.push(['seats',pieces.length,n]);
    for(const [i,r] of rects.entries()){
      if(!inside(r))errors.push(['screen',i+1,Math.round(r.x),Math.round(r.y),Math.round(r.bottom)]);
      for(let j=0;j<i;j++)if(overlap(rects[j],r)>.5)errors.push(['overlap',j+1,i+1]);
      for(const [j,box] of center.entries())if(overlap(r,box)>1)errors.push(['middle',i+1,j,Math.round(overlap(r,box))]);
      if(privateDesk){
        const el=pieces[i],name=el.querySelector('.ct-tag');
        if(r.width<43.9||r.height<43.9)errors.push(['touch',i+1,r.width]);
        if(!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))errors.push(['hit',i+1]);
        if(name.scrollWidth>name.clientWidth+1)errors.push(['name',i+1,name.scrollWidth,name.clientWidth]);
      }
    }
    for(const el of q('.ct-top,.ct-bottom,.ct-stage,.ct-privateHead,.ct-mobileBar,.ct-public,.cs-scene,.cs-hostGrid,.ct-footInner')){
      if(el.scrollWidth>el.clientWidth+2)errors.push(['overflow',el.className,el.scrollWidth-el.clientWidth]);
    }
    for(const el of q('.ct-top button,.ct-bottom button,.ct-mobileBar button,.ct-privateHead button')){
      const r=el.getBoundingClientRect();
      if(r.width&&(!inside(r)||!el.contains(document.elementFromPoint(r.x+r.width*.5,r.y+r.height*.5))))errors.push(['control',el.textContent]);
    }
    return {errors,table:[Math.round(table.width),Math.round(table.height)],piece:Math.round(rects[0]?.width*10)/10};
  },{n,privateDesk});
  return out;
}
async function publicLayout(v){
  const [w,h,side=0,bottom=0,top=0]=v,id=viewName(v),a=await openExample(browser,w,h);
  const {p,tap,cdp,ready,read,snap}=a;
  if(bottom)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:side,right:side,top,bottom}});
  await ready();await a.safe('public');
  const errors=[],sizes=[];
  try{
    await seats(a,5);
    for(let n=5;n<=13;n++){
      if(n>5)await tap('增加人数');
      await ready();
      const info=await inspect(a,n,false);
      sizes.push(info.piece);errors.push(...info.errors.map(error=>[n,...error]));
      if([5,8,13].includes(n)){
        if(['1440x900','667x320','390x844','320x568'].includes(id))await snap('公开-'+id+'-'+n);
        for(let j=0;j<sceneCount;j++){
          const sample=sampleFrame(n,(j+2)%sceneCount);
          assert.equal(await p.locator('.ct-reading strong').innerText(),sample.resilience+' / 4');
          assert.equal(await p.locator('.ct-departed').count(),sample.left?.length||0);
          assert.equal(await p.locator('.ct-order .ct-token').count(),n);
          assert.equal(await p.locator('.ct-shield,.cs-person,.ct-private,.cs-unveil,.cs-dialog').count(),0);
          if(j!==0)errors.push(...(await inspect(a,n,false)).errors.map(error=>[n,j,...error]));
          if(n===13&&j===3&&['667x320','1440x900','390x844'].includes(id))await snap('山洪-'+id);
          await tap('下一幕');await ready();
        }
      }
    }
    await a.safe('public');assert.equal(await read(),null);
    await tap('私桌试玩');await a.safe('cover');await tap('返回公开示例');await a.safe('public');
    if(errors.length)console.log('LAYOUT',id,errors.length,JSON.stringify(errors.slice(0,5)));
    report.layouts.push({id,counts:9,samples:27,errors,sizes,audit:await a.close()});
    console.log('public',id);
  }catch(e){await snap('公开异常-'+id).catch(()=>{});throw e;}
}

async function flow(v,n){
  const [w,h,side=0,bottom=0,top=0]=v,id=viewName(v)+'-'+n,a=await openExample(browser,w,h);
  const {p,b,tap,snap,read,ready,cdp,recover,safe,screen}=a;
  const photo=async name=>snap(name+'-'+id);
  try{
    if(bottom)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:side,right:side,top,bottom}});
    await seats(a,n);
    await tap('私桌试玩');await safe('cover');
    await tap('已停止共享，进入 '+n+' 人私桌');await ready();
    assert.equal(await screen(),'host');assert.equal(await read(),null);
    await photo('流程');
    await stage(a);
    const detail=await inspect(a,n,true);
    if(detail.errors.length)console.log('SEATS',id,JSON.stringify(detail.errors.slice(0,7)));
    await photo('私桌');
    const mobile=await p.locator('.ct-mobileBar').isVisible();
    const get=i=>p.locator('button.ct-shield[data-seat="'+i+'"]');
    await a.hit(get(1));assert.equal(await p.locator('.cs-seatInfo').count(),1);await tap('关闭');
    await tap('卡牌列表');assert.equal(await p.locator('.cs-players .cs-person').count(),n);
    await tap('返回私桌','秘密记录与日志');assert.equal(await p.locator('.cs-history').count(),1);
    await p.keyboard.press('Escape');await ready();
    await tap(mobile?'私桌遮屏':'遮屏');await safe('cover');
    await tap('确认公开展示');await safe('public');await ready();
    assert.equal(await p.locator('.ct-token').count(),n);
    assert.equal(await p.locator('.ct-private,.ct-shield,.ct-tag,.ct-privateCore,.ct-switches,.ct-host').count(),0);
    await tap('结束展示并遮屏','收回设备，返回主持页','已停止共享，返回主持');
    await leave(a);
    if(!bottom&&[[5,360],[5,1440],[13,667],[13,1440],[13,390],[13,320],[13,568]].some(([k,s])=>n===k&&s===w)){
      await tap('会话恢复与声音','开启本标签页恢复','开启保存');
      const original=await read();
      await tap('逐人查看身份','开始传递');
      for(let i=1;i<=n;i++){
        await safe('handoff');await tap('我是 '+i+' 号，查看身份');
        assert.equal(await p.locator('.cs-print').count(),1);
        assert.equal(await p.locator('.ct-stage,.ct-private,.cs-person').count(),0);
        assert.equal(await p.locator('.cs-privateArt img').getAttribute('alt'),ROLES[original.game.players[i-1].displayRole].name);
        await tap(i===n?'盖牌并交还协调员':'盖牌，交给下一位');
      }
      await safe('handoff');
      await tap('由协调员收回','已停止共享，返回主持','已完成互认');
      for(let i=0;i<2;i++)await b('跳过本步').press('Enter');
      await stage(a);await tap('点选目标');await ready();
      const actor=original.game.players.find(x=>x.role==='puppeteer');
      assert.ok(await get(actor.seat).isDisabled());
      await a.hit(get(1));await ready();await a.hit(get(4));await ready();
      const draft=await read();
      assert.equal(draft.targetDraft,'s0');assert.equal(draft.targetDraft2,'s3');
      assert.equal(await p.locator('.ct-chosen').count(),2);
      await photo('双目标');
      await tap(mobile?'私桌遮屏':'遮屏','确认公开展示');await safe('public');
      assert.equal(await p.locator('.ct-chosen,.ct-tag,.ct-privateCore,.cs-person').count(),0);
      await photo('选中后公开');
      await recover();assert.deepEqual(await read(),draft);
      await tap('查验两人');
      assert.match(await p.locator('.cs-previous').innerText(),/1、4 号/);
      await b('跳过本步').press('Enter');
      await tap('结束首夜','进入第一日','翻天气','进入讨论');
      await stage(a);await tap('点选提名');await ready();
      await a.hit(get(1));await ready();await a.hit(get(2));await ready();
      const vote=await read();
      assert.equal(vote.nomFrom,'s0');assert.equal(vote.nomTo,'s1');
      assert.equal(vote.game.dayState.nominations.length,0);
      await leave(a);await tap('提交提名');
      assert.equal((await read()).game.dayState.nominations.length,1);
      await tap('会话恢复与声音','关闭并清除记录','确认清除');
      assert.equal(await read(),null);
      detail.full=true;
    }
    report.flows.push({id,n,...detail,audit:await a.close()});
    console.log('private',id);
  }catch(e){await photo('异常').catch(()=>{});throw e;}
}
try{
  const mode=process.argv[2]||'all';
  for(const v of views){
    if(process.argv.length>3&&!process.argv.slice(3).includes(viewName(v)))continue;
    if(mode!=='private')await publicLayout(v);
    if(mode!=='public')for(const n of [13,5])await flow(v,n);
  }
  assert.ok(report.layouts.length+report.flows.length>0);
  assert.ok([...report.layouts,...report.flows].every(test=>test.errors.length===0),'牌桌布局错误');
}finally{save('table-ui',report);await browser.close();}
