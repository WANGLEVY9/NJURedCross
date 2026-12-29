/* global document, window, HTMLCanvasElement, requestAnimationFrame, WebGL2RenderingContext */
// Exercise the same GLB twice, with WebGL 2 on the host and with both GPU and WebGL disabled.
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { launch, openExample, file, hash, save } from './climate-browser.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const report={sha256:hash(file),cases:[]};
const shots=[[1440,900],[390,844],[667,320],[320,568]];
const select=process.argv[2];
const label=(w,h)=>w+'x'+h;
const round=x=>+x.toFixed(1);
const median=x=>x.sort((a,b)=>a-b)[Math.floor(x.length/2)];
async function exercise(browser,kind,w,h){
  const id=kind+'-'+label(w,h),a=await openExample(browser,w,h);
  const {p,tap,cdp,ready,snap,safe,read}=a;
  const stages={};
  async function collect(tag,photo=false){
    await ready();
    const result=await p.evaluate(()=>{
      const stage=document.querySelector('.ct-stage'),canvas=stage.querySelector('canvas.ct-surface');
      const gl=canvas.getContext('webgl2');
      return {kind:stage.dataset.render,width:canvas.width,height:canvas.height,
        lens:+canvas.dataset.lens,triangles:+canvas.dataset.triangles,webgl:!!gl,
        depth:gl?.getContextAttributes()?.depth??null,privateNodes:document.querySelectorAll('.ct-shield').length};
    });
    assert.equal(result.kind,kind);
    assert.equal(result.webgl,kind==='webgl');
    if(kind==='webgl')assert.equal(result.depth,true);
    assert.ok(result.triangles>32000&&result.lens>0&&result.lens<120);
    if(photo)await snap('三维-'+id+'-'+tag);
    result.image=digest(await p.screenshot());
    stages[tag]=result;
    return result;
  }
  try{
    const start=await collect('公开');
    const performanceInfo=await p.evaluate(()=>({
      load:performance.getEntriesByType('navigation')[0].loadEventEnd,
      firstReadyUpperBound:performance.now()
    }));
    await safe('public');
    assert.equal(await read(),null);
    await tap('3D 看桌');await safe('public');
    const original=await collect('模型',true);
    const box=await p.locator('.ct-inspection').boundingBox();
    const x=box.x+box.width*.5,y=box.y+box.height*.5;
    const touch=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{
      type,touchPoints:points.map(([x,y],id)=>({id,x,y,radiusX:3,radiusY:3}))
    });
    if(w>=1000){
      await p.mouse.move(x,y);
      await p.mouse.down();
      await p.mouse.move(x+w*.22,y+70,{steps:6});
      await p.mouse.up();
    }else{
      await touch('touchStart',[[x,y]]);
      for(let t=1;t<=5;t++)await touch('touchMove',[[x+w*.042*t,y+5*t]]);
      await touch('touchEnd',[]);
    }
    const moved=await collect('转桌',true);
    assert.notEqual(original.image,moved.image);
    assert.notEqual(original.lens,moved.lens,'camera must move in three dimensions');
    assert.equal(moved.triangles,original.triangles);
    if(w>=1000){
      await p.mouse.wheel(0,-130);
    }else{
      await touch('touchStart',[[x-32,y],[x+32,y]]);
      await touch('touchMove',[[x-43,y],[x+43,y]]);
      await touch('touchMove',[[x-54,y],[x+54,y]]);
      await touch('touchEnd',[]);
    }
    const zoom=await collect('拉近');
    assert.ok(zoom.lens<moved.lens-1,JSON.stringify([zoom.lens,moved.lens]));
    await tap('复位');
    const reset=await collect('复位');assert.equal(reset.lens,original.lens);
    await tap('俯视');const top=await collect('俯视');
    await tap('侧视');const side=await collect('侧视',w>=1000);
    assert.notEqual(top.image,side.image);
    await tap('放大模型');const plus=await collect('按钮放大');
    assert.ok(plus.lens<side.lens);
    await tap('缩小模型');const minus=await collect('按钮缩小');assert.equal(side.lens,minus.lens);
    await p.locator('.ct-inspection').focus();
    await p.keyboard.press('ArrowUp');
    const key=await collect('键盘');assert.notEqual(key.lens,side.lens);
    await tap('复位');await ready();
    // Measure actual event to the next animation frame after the GL submission. No continuous rendering is needed.
    const timing=await p.evaluate(async()=>{
      const scene=document.querySelector('.ct-inspection');
      const next=()=>new Promise(r=>requestAnimationFrame(r));
      const elapsed=[];
      for(let i=0;i<12;i++){
        await next();
        const start=performance.now();
        scene.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
        await next();await next();
        elapsed.push(performance.now()-start);
      }
      return elapsed;
    });
    await tap('返回牌桌');
    const back=await collect('回桌');
    assert.equal(back.triangles,start.triangles);assert.equal(back.lens,start.lens);
    await tap('3D 看桌');
    await ready();await p.keyboard.press('Escape');await safe('cover');
    assert.equal(await p.locator('canvas').count(),0);
    await tap('返回公开示例');await ready();await safe('public');
    await tap('私桌试玩');await safe('cover');
    await tap('已停止共享，进入 8 人私桌');
    if(await p.locator('.ct-mobileSwap').isVisible())await tap('3D 私桌');
    const priv=await collect('私桌');
    assert.equal(priv.privateNodes,8);
    assert.ok(priv.triangles<start.triangles);
    await tap('切换牌桌视角');const low=await collect('私桌低视角');
    assert.notEqual(low.lens,priv.lens);
    const mobile=await p.locator('.ct-mobileBar').isVisible();
    await tap(mobile?'私桌遮屏':'遮屏');await safe('cover');
    await tap('确认公开展示');await safe('public');
    const pub=await collect('投屏');
    assert.equal(pub.privateNodes,0);
    assert.equal(await p.locator('.ct-tag,.ct-badge,.ct-privateCore,.ct-host').count(),0);
    assert.equal(await p.locator('.ct-angle').innerText(),'斜视','private camera must not change public preset');
    await tap('结束展示并遮屏');await safe('cover');
    assert.equal(await p.locator('canvas').count(),0);
    assert.equal(await read(),null);
    report.cases.push({id,stages,load:round(performanceInfo.load),
      throughFirstAuditCapture:round(performanceInfo.firstReadyUpperBound),
      input:w>=1000?'mouse and wheel':'CDP touch and pinch',medianTwoFrames:round(median(timing)),
      maxTwoFrames:round(Math.max(...timing)),audit:await a.close()});
    console.log('PASS',id,round(median(timing)),round(Math.max(...timing)));
  }catch(e){await snap('模型异常-'+id).catch(()=>{});throw e;}
}

async function lostContext(browser){
  const a=await openExample(browser,667,320);
  const {p,tap,ready,safe}=a;
  async function lose(){
    await ready();
    assert.equal(await p.locator('.ct-stage').getAttribute('data-render'),'webgl');
    const enabled=await p.evaluate(()=>{
      const gl=document.querySelector('.ct-surface').getContext('webgl2');
      const extension=gl.getExtension('WEBGL_lose_context');
      extension?.loseContext();
      return !!extension;
    });
    assert.ok(enabled);
    await p.waitForSelector('.ct-stage[data-render="software"]');
  }
  await tap('私桌试玩','已停止共享，进入 8 人私桌','3D 私桌');
  await lose();
  assert.equal(await p.locator('.ct-shield').count(),8);
  await a.hit(p.locator('.ct-shield[data-seat="1"]'));await tap('关闭','私桌遮屏');
  await safe('cover');
  await tap('确认公开展示');await ready();await safe('public');
  assert.equal(await p.locator('.ct-stage').getAttribute('data-render'),'software');
  await p.keyboard.press('Escape');await safe('cover');
  const expected=['THREE.WebGLRenderer: Context Lost.'];
  report.contextLoss={simulated:true,from:'webgl',to:'software',expected,audit:await a.check(expected)};
  await a.context.close();
  console.log('PASS WebGL context loss during private review');
}

try{
  for(const kind of ['webgl','software']){
    if(select&&select!==kind)continue;
    const b=await launch(kind==='webgl'?[]:['--disable-webgl','--disable-gpu']);
    report.browser=b.version();
    try{
      for(const [w,h] of shots){
        if(process.argv.length>3&&!process.argv.slice(3).includes(label(w,h)))continue;
        await exercise(b,kind,w,h);
      }
      if(kind==='webgl')await lostContext(b);
    }finally{await b.close();}
  }
  assert.ok(report.cases.length);
}finally{save('perspective',report);}
