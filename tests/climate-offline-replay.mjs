/* global MouseEvent */
import assert from 'node:assert/strict';
import { launch, open, chooseGame, save, hash, file } from './climate-browser.mjs';
import { NIGHT_ORDER, WEATHER, ROLES } from '../public/app/games/climate/data.js';
import { publicFrame } from '../public/app/games/climate/session.js';

const browser=await launch();
const report={sha256:hash(file),browser:browser.version(),pairs:[]};

async function game(n,seed,resume,baseline){
  const [width,height]=resume?(n===13?[667,320]:[360,640]):[1440,900];
  const a=await open(browser,width,height);
  const {p,tap,b,read,screen,safe,snap,recover,geometry}=a;
  const savepoint=[],days=[];
  let refreshes=0,repeated=0,last='';
  const capture=async label=>snap(n+'人-'+width+'x'+height+'-'+label);
  const get=(name)=>p.getByRole('combobox',{name,exact:true});
  const select=(name,value)=>get(name).selectOption(value);
  async function checkpoint(label,refresh=false){
    last=label;
    const d=await read();
    assert.ok(d);
    const point={label,data:d};
    if(baseline)assert.deepEqual(point,baseline[savepoint.length],label+' 恢复后偏离连续局');
    savepoint.push(point);
    if(resume&&refresh){
      await recover();refreshes++;
    }
    return d;
  }
  async function repeat(name){
    const element=await b(name).elementHandle();
    await tap(name);
    assert.ok(!await element.evaluate(x=>x.isConnected),name+' 未生效');
    const d=await read();
    await element.evaluate(x=>{x.click();x.dispatchEvent(new MouseEvent('click',{detail:2,bubbles:true}));});
    await element.dispose();repeated++;
    assert.deepEqual(await read(),d);
  }
  async function show(label,reveal=false){
    const d=await read();
    const frame=publicFrame(d.game);
    await tap('遮屏');await safe('cover');
    if(reveal){
      await tap('公开全部身份','保持遮屏');await safe('cover');
    }else assert.equal(await b('公开全部身份').count(),0);
    await tap('确认公开展示');await safe('public');
    if(await p.locator('.ct-public').count()){
      // Audit the immediate DOM above and the painted model below, after the day's texture has decoded.
      await a.ready();await safe('public');
      assert.equal(await p.locator('.ct-stage').getAttribute('data-render'),'webgl');
      const s=d.game;
      assert.equal(await p.locator('.ct-token').count(),s.playerCount);
      assert.equal(await p.locator('.ct-reading strong').innerText(),s.resilience+' / 4');
      assert.equal(await p.locator(s.winner?'.ct-data h2':'.ct-when span').innerText(),frame.title);
      const out=await p.locator('.ct-departed').evaluateAll(list=>list.map(el=>Number(el.dataset.number)));
      assert.deepEqual(out,s.phase==='day'?s.players.filter(p=>p.left).map(p=>p.seat):[]);
      const result=s.phase==='day'&&s.dayState.result;
      if(result){
        const line=await p.locator('.ct-result').textContent();
        assert.ok(line.includes('第 '+result.round+' 轮 · 最高 '+result.top+' 票'));
        if(result.executed)assert.ok(line.endsWith(s.players.find(p=>p.id===result.executed).seat+' 号离队'));
      }
    }else{
      assert.equal(await p.locator('.cs-projectionInfo h2').innerText(),frame.title);
      assert.deepEqual(await p.locator('.cs-projectionInfo p').allTextContents(),frame.rows);
    }
    if(frame.weather)assert.equal(await p.locator('.cs-public img').getAttribute('alt'),WEATHER[frame.weather].name);
    await capture(label);
    await tap('结束展示并遮屏');await safe('cover');
    assert.deepEqual(await read(),d);
    await tap('收回设备，返回主持页','已停止共享，返回主持');
  }
  async function skip(){
    const before=(await read());
    const button=b('跳过本步');
    await button.press('Enter');
    const after=await read();
    assert.equal(after.game.log.length,before.game.log.length+1);
    assert.equal(after.game.log.at(-1).kind,'skip');
  }
  async function fillVotes(choices){
    const rows=p.locator('.cs-ballots select');
    assert.equal(await rows.count(),n);
    for(let i=0;i<choices.length;i++)await rows.nth(i).selectOption(choices[i]);
  }
  async function ballots(day){
    const need=Math.ceil(n/2)-(day===5?1:0);
    for(const [from,to] of [['s0','s1'],['s1','s0']]){
      await select('提名者',from);await select('被提名者',to);await tap('提交提名');
    }
    await fillVotes(['s1','s0']);
    await checkpoint(day+' 日首轮平票草稿',day===1);
    await tap('核对并结算');
    assert.match(await p.locator('.cs-dialog').innerText(),new RegExp('门槛为 '+need+' 票'));
    await repeat('提交并结算');
    const tied=await checkpoint(day+' 日首轮结算',day===5);
    assert.deepEqual(tied.game.dayState.result.tied,['s1','s0']);
    assert.equal(tied.game.dayState.result.need,need);
    assert.equal(tied.game.dayState.result.executed,null);
    await repeat('进入复表决');
    const k=day===5?need:need-1;
    await fillVotes(Array(need-1).fill('s1'));
    const draft=await checkpoint(day+' 日复投差一票',true);
    assert.equal(Object.keys(draft.voteDraft).length,need-1);
    assert.match(await p.locator('.cs-meter').innerText(),new RegExp('已录 '+(need-1)+'/'));
    if(day===5)await p.locator('.cs-ballots select').nth(need-1).selectOption('s1');
    await tap('核对并结算');
    if(day===5)await capture('山洪复投核对');
    await repeat('提交并结算');
    const result=await checkpoint(day+' 日复投结算',true);
    const r=result.game.dayState.result;
    assert.equal(r.top,k);assert.equal(r.need,need);
    assert.equal(r.executed,day===5?'s1':null);assert.equal(r.round,2);
    assert.equal(await b('核对并结算').count(),0);
    assert.equal(await b('进入复表决').count(),0);
    if(day===5)await show('山洪复投投屏');
  }
  try{
    const g=await chooseGame(a,n,'断电之夜',seed);
    await checkpoint('首夜开局');
    await tap('已完成互认');
    await skip();await skip();
    await select('选择目标','s0');await select('第二个目标','s3');
    await checkpoint('首夜双目标草稿',true);
    await tap('角色图鉴','天气图鉴','魔典主持');
    assert.equal(await get('选择目标').inputValue(),'s0');
    assert.equal(await get('第二个目标').inputValue(),'s3');
    await tap('查验两人');
    assert.match(await p.locator('.cs-previous').innerText(),/1、4 号/);
    await tap('上一项');assert.match(await p.locator('.cs-dialog').innerText(),/1、4 号/);
    await tap('返回当前口令');await checkpoint('首夜双目标完成',true);
    await skip();
    await tap('结束首夜','进入第一日');
    for(let day=1;day<=7;day++){
      const current=await checkpoint('第 '+day+' 日黎明',day===3);
      assert.equal(current.game.day,day);
      if(day===3){
        assert.match(await p.locator('.cs-tip').innerText(),/奇数/);
        await show('黎明投屏');
      }
      await repeat('翻天气');
      await geometry('.cs-reveal>.cs-btn',44);
      if(day===2)await capture('雷电黄色预警');
      await tap('进入讨论');
      const morning=await checkpoint('第 '+day+' 日翻牌后',day===4);
      console.log(n,resume?'恢复':'连续',day,morning.game.weather.current);
      assert.equal(morning.game.weather.current,g.weather.deck[day-1]);
      assert.equal(morning.game.dayState.noNominate,day===4);
      if(day===1||day===5)await ballots(day);
      if(day===2)await show('雷电投屏');
      if(day===4){
        assert.equal(await b('提交提名').count(),0);
        assert.equal(await b('核对并结算').count(),0);
        assert.match(await p.locator('.cs-dayHead').innerText(),/寒潮次日/);
        await capture('寒潮次日');
      }
      if(day===6&&n===5){
        await select('提名者','s0');await select('被提名者','s2');await tap('提交提名');
        const picks=p.locator('.cs-ballots select');
        for(const i of [0,2])await picks.nth(i).selectOption('s2');
        await tap('核对并结算');await repeat('提交并结算');
      }else{
        const before=await read();
        await tap('结束白天','返回修改');assert.deepEqual(await read(),before);
        await tap('结束白天');
        if(resume&&day===5){
          await recover();refreshes++;
          assert.equal(await p.locator('.cs-dialog').count(),0);
          await tap('结束白天');
        }
        await repeat('确认结算');
      }
      const after=await checkpoint('第 '+day+' 日结束',day===5);
      const {game:s}=after;
      const logs=Object.fromEntries(['vote','summary','death','win','weather','intel'].map(kind=>[kind,s.log.filter(x=>x.kind===kind).length]));
      const left=s.players.filter(x=>x.left).map(x=>x.seat);
      days.push({day,weather:WEATHER[s.weather.current].name,noNominate:s.dayState.noNominate,
        resilience:s.resilience,left,winner:s.winner,totalLogs:s.log.length,logs});
      assert.equal(s.resilience,(n===5?[3,3,3,3,2,2]:[3,3,3,3,2,1,0])[day-1]);
      if(day===5){
        assert.deepEqual(after.progress.lastSummary.left,[2]);
        assert.match(await p.locator('.cs-summary').textContent(),/2 号/);
      }
      if(s.winner)break;
      assert.equal(s.phase,'night');
      for(const [i,{key:role}] of NIGHT_ORDER.entries()){
        assert.equal((await read()).game.step,i);
        await geometry('.cs-nightFoot button',44);
        if(role==='dawn')break;
        if(day===2&&role==='guardian'){
          await select('选择目标','s0');await select('第二个目标','s3');
          await tap('暂存','暂存并遮屏');await safe('cover');
          await tap('收回设备，返回主持页','已停止共享，返回主持');
          await checkpoint('双守护草稿',true);
          await tap('玩法说明','魔典主持');
          assert.equal(await get('选择目标').inputValue(),'s0');
          assert.equal(await get('第二个目标').inputValue(),'s3');
          await tap('确认守护');await checkpoint('双守护提交',true);
          assert.match(await p.locator('.cs-previous').innerText(),/1、4 号/);
          await capture('夜间进度');
        }else if(day===2&&role==='leader'){
          await select('选择目标','s0');await tap('蛊惑目标');
          assert.equal((await read()).game.night.leaderAction.blocked,true);
          await show('普通夜投屏');
        }else if(day===4&&n===13&&role==='stationchief'){
          await select('选择目标','s0');await select('第二个目标','s3');await tap('查验两人');
          assert.equal((await read()).game.dayState.postponed.length,1);
          await checkpoint('阵雨延迟查验',true);
        }else await skip();
      }
      await tap('进入黎明');await repeat('进入白天');
    }
    const final=await checkpoint('终局',true);
    const {game:s}=final;
    assert.equal(s.winner,n===5?'community':'evil');
    assert.equal(s.log.filter(x=>x.kind==='win').length,1);
    assert.equal(s.log.filter(x=>x.kind==='summary').length,n===5?5:7);
    assert.equal(s.log.filter(x=>x.text.includes('阵雨延迟交付')).length,n===5?0:1);
    assert.deepEqual(s.players.filter(x=>x.left).map(x=>x.seat),n===5?[2,3]:[2]);
    await show('终局未揭晓',true);
    await tap('终局展示','公开全部身份');
    assert.equal(await p.locator('.cs-finalSeat').count(),0);
    const prompt=await a.ax();
    for(const r of Object.values(ROLES))assert.ok(!prompt.includes(r.name));
    await tap('确认揭晓');
    assert.equal(await p.locator('.cs-finalSeat').count(),n);
    assert.equal(await p.locator('.cs-entry,.cs-person,.cs-history,.cs-callPanel,select').count(),0);
    assert.deepEqual(await p.locator('.cs-finalSeat img').evaluateAll(imgs=>imgs.map(i=>i.alt)),s.players.map(x=>ROLES[x.role].name));
    await geometry('.cs-public button');await capture('同意后揭晓');
    await tap('结束展示并遮屏');await safe('cover');
    await tap('确认公开展示');await safe('public');
    await recover();refreshes++;
    await tap('终局展示','确认公开展示');await safe('public');
    assert.deepEqual(await read(),final);
    await tap('结束展示并遮屏','收回设备，返回主持页','已停止共享，返回主持');
    await tap('会话恢复与声音','关闭并清除记录','确认清除');
    assert.equal(await read(),null);
    if(baseline)assert.equal(savepoint.length,baseline.length);
    const audit=await a.close();
    return {savepoint,record:{width,height,n,seed,resume,refreshes,repeated,checkpoints:savepoint.length,days,audit}};
  }catch(e){
    await capture('回放异常').catch(()=>{});
    console.error('上一个核对点',last,(await screen().catch(()=>null)),e.message.slice(0,300));
    throw e;
  }
}

try{
  for(const [n,seed] of [[5,48],[13,9]]){
    if(process.argv[2]&&Number(process.argv[2])!==n)continue;
    const live=await game(n,seed,false);
    const resumed=await game(n,seed,true,live.savepoint);
    assert.deepEqual(live.record.days,resumed.record.days);
    report.pairs.push({n,seed,continuous:live.record,resumed:resumed.record,matched:true});
    console.log('PASS',n,resumed.record.checkpoints,resumed.record.refreshes);
  }
  assert.ok(report.pairs.length);
}finally{await browser.close();save('replay',report);}
