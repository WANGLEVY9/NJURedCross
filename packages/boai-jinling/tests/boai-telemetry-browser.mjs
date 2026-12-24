/* global process, URL, window */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { start } from './boai-telemetry-fixture.mjs';

async function openPage(){
  const browser=await chromium.launch(process.env.BOAI_CHROMIUM
    ? {executablePath:process.env.BOAI_CHROMIUM} : {channel:'chrome'});
  const page=await browser.newPage();
  return {browser,page};
}

test('浏览器实测渲染、开房、轮询、实时首帧、HTTP 错误与写入超时',async t=>{
  const {origin,records,waitFor}=await start(t,true,process.env.BOAI_TEST_PACK);
  const {browser,page}=await openPage();
  try {
    const sent=[];
    page.on('request',req=>{
      if(new URL(req.url()).pathname==='/api/telemetry/client') sent.push(req.postDataJSON());
    });
    // Include fast successes in the platform's 5% sample on this test page.
    await page.addInitScript(()=>{Math.random=()=>0;});
    await page.goto(origin+'/games/boai');
    await page.getByText('房间联机',{exact:true}).click();
    await page.fill('#nickname','测试隐私昵称');
    await page.getByText('创建房间',{exact:true}).click();
    await page.locator('.room-code strong').waitFor();
    const {roomId,token}=await page.evaluate(()=>JSON.parse(window.sessionStorage.getItem('nhrc-boai-room')));
    assert.ok(roomId && token);
    const observed=match=>waitFor(r=>r.type==='browser' && match(r));
    for(const phase of ['module','render','paint']){
      await observed(r=>r.phase===phase && r.outcome==='success');
    }
    async function paired(report){
      assert.ok(report.requestId);
      const server=await waitFor(r=>r.type==='http' && r.requestId===report.requestId);
      assert.equal(server.route,report.route);
      assert.equal(server.method,report.method);
      assert.equal(server.status,report.status);
      assert.equal(server.clientTrace,report.clientTrace);
    }
    for (const path of ['/rooms','/state']){
      const response=await observed(r=>r.route.endsWith(path) && r.status===200 && r.outcome==='success');
      assert.ok(response.clientTrace);
      await paired(response);
    }
    const stream=await observed(r=>r.route.endsWith('/events') && r.status===200 && r.outcome==='success');

    // Exercise the real write deadline without processing a second write.
    const join=code=>page.evaluate(async id=>{
      const {BoaiClient}=await import('/app/games/boai/online.js');
      const transport=await import('/app/core/api.js');
      const client=new BoaiClient({transport});
      try {await client.join(id,'测试隐私昵称');}
      catch(error){return error.status || error.message;}
    },code);
    assert.equal(await join(roomId==='ZZZZ'?'YYYY':'ZZZZ'),404);
    const failed=await observed(r=>r.status===404 && r.outcome==='http');
    await paired(failed);
    let writes=0;
    await page.route('**/rooms/TTTT/join',()=>{writes++;});
    assert.match(await join('TTTT'),/超时/);
    const timeout=await observed(r=>r.outcome==='timeout' && r.method==='POST');
    assert.ok(timeout.clientTrace && timeout.durationMs>=11900);
    assert.equal(timeout.status,0);
    assert.equal(writes,1);
    await page.close();
    await paired(stream);
    assert.ok(sent.length>=8);
    for (const secret of [token,'/'+roomId,'/TTTT','/ZZZZ','/YYYY','测试隐私昵称','?seat','token=',origin]){
      assert.equal(JSON.stringify([sent,records]).includes(secret),false);
    }
  } finally {await browser.close();}
});

test('关闭监控时仍可开房，浏览器不发送采样请求',async t=>{
  const {origin,records}=await start(t,false,process.env.BOAI_TEST_PACK);
  const {browser,page}=await openPage();
  try {
    const reports=[];
    page.on('request',req=>{
      if(new URL(req.url()).pathname==='/api/telemetry/client') reports.push(req.method());
    });
    await page.addInitScript(()=>{Math.random=()=>0;});
    await page.goto(origin+'/games/boai');
    await page.getByText('房间联机',{exact:true}).click();
    await page.fill('#nickname','测试隐私昵称');
    const poll=page.waitForResponse(res=>new URL(res.url()).pathname.endsWith('/state'));
    await page.getByText('创建房间',{exact:true}).click();
    await page.locator('.room-code strong').waitFor();
    assert.equal((await poll).status(),200);
    await page.close();
    assert.deepEqual(reports,[]);
    assert.deepEqual(records,[]);
  } finally {await browser.close();}
});
