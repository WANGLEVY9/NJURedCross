/* global document, window, PageTransitionEvent */
// Run after node scripts/build-climate.mjs. All screenshots and reports stay in the ignored test-results tree.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { launch, open, chooseGame, save, hash, file, key, url } from './climate-browser.mjs';
import { ROLES } from '../public/app/games/climate/data.js';

const cases=[
  [13,667,320],[5,667,320],[5,360,640],[13,390,844],
  [5,1440,900],[13,1440,900],[5,320,568],[13,568,320],[13,844,390],
  [6,390,844,3],[11,667,320,1]
];
const focus=process.argv.slice(2);
const browser=await launch();
const report={file:path.basename(file),sha256:hash(file),browser:browser.version(),cases:[]};
try{
  for(const [n,width,height,maskSeed] of cases){
    const id=n+'人-'+width+'x'+height;
    if(focus.length&&!focus.includes(id))continue;
    const a=await open(browser,width,height);
    const {p,tap,b,read,screen,geometry,snap,safe,ax,recover,reload}=a;
    const item={id,n,width,height,input:width<1000?'touch':'mouse',seats:0};
    const demo=await p.locator('.ct-demo').count()>0;
    const capture=async label=>snap(id+'-'+label);
    try{
      const g=await chooseGame(a,n,maskSeed?'沉雷过境':'第一波预警',maskSeed||1);
      await geometry('.cs-barTools button,.cs-nightFoot button,.cs-passCards');
      await capture('主持');
      await tap('逐人查看身份','开始传递');
      for(let i=1;i<=n;i++){
        const player=g.players[i-1],role=ROLES[player.displayRole];
        const flip='我是 '+i+' 号，查看身份';
        const checkFace=async()=>{
          assert.equal(await screen(),'identity');
          await geometry('.cs-privateFoot button',44);
          assert.equal(await p.locator('.cs-print').count(),1);
          assert.equal(await p.locator('.cs-privateArt img').getAttribute('alt'),role.name);
          assert.equal(await p.locator('.cs-privateText p').textContent(),role.ability);
          const title=await p.locator('.cs-privateText h2').innerText();
          assert.equal(title,role.id==='vagrant'?'流浪汉（结对员）':role.name);
          assert.equal(await p.locator('.cs-roster,.cs-entry,.cs-dialog,.cs-person,.cs-callPanel').count(),0);
          assert.equal(await p.evaluate(()=>document.activeElement.textContent),i+' 号 · 仅本人可见');
          const axt=await ax();
          assert.ok(axt.includes(role.name));
          if(player.role==='intern'){
            const content=(await p.locator('body').textContent())+axt;
            assert.doesNotMatch(content,/实习生|假面|模拟回复/);
            const image=await p.locator('.cs-privateArt img').getAttribute('src');
            const original=fs.readFileSync('public/assets/climate/portraits/'+role.id+'.webp');
            assert.ok(original.equals(Buffer.from(image.split(',')[1],'base64')),'假面图与原牌不一致');
            item.mask=role.name;
          }
        };
        await safe('handoff');
        assert.equal((await read()).progress.dealtSeats,i-1);
        if(i===1)await capture('交接');
        await tap(flip);
        await checkFace();
        if(i===1||player.role==='intern')await capture(player.role==='intern'?'假面':'本人看牌');
        if(i===1){
          await p.evaluate(()=>{
            Object.defineProperty(document,'hidden',{value:true,configurable:true});
            document.dispatchEvent(new Event('visibilitychange'));
            delete document.hidden;
            document.dispatchEvent(new Event('visibilitychange'));
          });
          await safe('handoff');
          await tap(flip);await checkFace();
          await p.evaluate(()=>window.dispatchEvent(new Event('blur')));
          await safe('handoff');
          await tap(flip);await checkFace();
          await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
          await safe('handoff');
          await tap(flip);await checkFace();
        }
        if(i===2||player.role==='intern'){
          await recover();
          await tap('继续看牌 · '+i+' 号','开始传递');
          await safe('handoff');
          await tap(flip);await checkFace();
          await p.keyboard.press('Escape');await safe('handoff');
          await tap('暂停并交还协调员','保持遮屏');await safe('handoff');
          await tap('暂停并交还协调员','已停止共享，返回主持');
          await tap('已完成互认');
          assert.equal(await p.locator('.cs-dialog h2').innerText(),'尚未全部看牌');
          await tap('返回继续看牌','继续看牌 · '+i+' 号','开始传递');
          await safe('handoff');
          await tap(flip);await checkFace();
        }
        await tap(i===n?'盖牌并交还协调员':'盖牌，交给下一位');
        await p.keyboard.press('Enter');
        await p.keyboard.press('Space');
        assert.equal(await screen(),'handoff');
        assert.equal((await read()).progress.dealtSeats,i);
        item.seats++;
      }
      assert.equal(Boolean(item.mask),Boolean(maskSeed));
      await safe('handoff');await capture('收回');
      await tap('由协调员收回','保持遮屏');await safe('handoff');
      await tap('由协调员收回','已停止共享，返回主持');
      assert.ok(await b('已全部看牌').isDisabled());
      await tap('已完成互认','上一项','返回当前口令','暂存','暂存并遮屏');
      await safe('cover');await capture('遮屏');
      await tap('确认公开展示');
      await safe('public');await capture('首夜投屏');
      await tap('结束展示并遮屏','收回设备，返回主持页','已停止共享，返回主持');
      const history=await read();
      assert.equal(history.progress.first,1);
      await recover();
      assert.equal(await b('已完成互认').count(),0);
      assert.equal(await p.locator('.cs-callPanel h2').innerText(),'囤积者');
      await tap('会话恢复与声音','关闭并清除记录','取消');
      assert.deepEqual(await read(),history);
      await tap('会话恢复与声音','关闭并清除记录','确认清除');
      assert.equal(await read(),null);
      await reload();
      if(demo){
        await a.ready();await safe('public');
        assert.equal(await read(),null);
        await tap('返回大厅');
      }
      assert.equal(await screen(),'host');
      assert.equal(await b('开始游戏').count(),1);
      await tap('开始游戏','开始发牌','会话恢复与声音','开启本标签页恢复','开启保存');
      assert.ok(await read());
      await reload();await safe('restore');
      await tap('清除恢复记录','确认清除');
      assert.equal(await read(),null);
      assert.equal(await b('开始游戏').count(),1);
      await tap('开始游戏','开始发牌','会话恢复与声音','开启本标签页恢复','开启保存');
      assert.ok(await read());
      item.audit=await a.check();
      const fresh=await a.context.newPage();
      await p.close();await fresh.goto(url);
      assert.equal(await fresh.evaluate(k=>sessionStorage.getItem(k),key),null);
      assert.equal(await fresh.locator(demo?'.ct-demo':'.cs-landing').count(),1);
      assert.equal(await fresh.locator('.ct-private,.cs-person,.cs-dialog,.cs-privateArt').count(),0);
      await fresh.close();await a.context.close();
      item.passed=true;console.log('PASS',id,item.seats,item.mask||'');
      report.cases.push(item);
    }catch(e){
      await capture('异常').catch(()=>{});
      console.error(id,await screen().catch(()=>null),e.message.slice(0,300));
      throw e;
    }
  }
  assert.ok(report.cases.length);
}finally{
  save('handoff',report);await browser.close();
}
