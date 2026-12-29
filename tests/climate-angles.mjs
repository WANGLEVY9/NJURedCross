/* global innerWidth, innerHeight, document, getComputedStyle */
// Verify physical camera and layout changes against the final file, including constrained viewports.
import assert from 'node:assert/strict';
import { launch, openExample, hash, file, save } from './climate-browser.mjs';

const software=process.argv[2]==='software';
const browser=await launch(software?['--disable-webgl','--disable-gpu']:[]);
const views=[[667,320],[568,320],[320,568],[390,844],[360,640],[844,390],[768,1024],[1024,768],
 [1280,720],[1440,900],[1920,1080],[1366,768],[667,320,44,21,0],[390,844,0,34,47],[844,390,47,21,0],
 [640,360],[375,667],[375,812],[412,915],[959,540],[961,541],[700,700],[1180,820],[1280,600],[1024,576]];
const report={sha256:hash(file),browser:browser.version(),renderer:software?'software':'webgl',cases:[]};

async function validate(a,privateDesk,count){
  const {p}=a;
  const d=await p.evaluate(({host,count,kind})=>{
    const stage=document.querySelector('.ct-stage');
    const canvas=stage.querySelector('canvas.ct-surface');
    const errors=[];
    const label=document.querySelector('.ct-angle')?.innerText;
    const pieces=[...stage.querySelectorAll(host?'.ct-shield':'.ct-token')];
    const banner=stage.querySelector(host?'.ct-privateCore':'.ct-core');
    const get=r=>r.getBoundingClientRect();
    const items=pieces.map(get);
    const inner=[...banner.querySelectorAll(host?':scope>*':'.ct-card,.ct-when,h2,.ct-instrument,.ct-result')].map(get).filter(r=>r.height>0);
    const overlap=(r,s)=>Math.min(Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top),Math.min(r.right,s.right)-Math.max(r.left,s.left));
    if(pieces.length!==count)errors.push(['count',pieces.length,count]);
    if(stage.dataset.render!==kind||!(Number(canvas?.dataset.triangles)>32000))errors.push(['render',stage.dataset.render]);
    const viewport=r=>r.x>=-.5&&r.y>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5;
    for(const [i,r] of items.entries()){
      if(!viewport(r))errors.push(['outside',i+1]);
      if(host&&(r.width<43.9||r.height<43.9))errors.push(['target',i+1]);
      if(host&&!pieces[i].contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))errors.push(['hit',i+1]);
      for(const [j,rr] of inner.entries())if(overlap(r,rr)>1)errors.push(['centre',i+1,j]);
      for(let j=0;j<i;j++)if(overlap(items[j],r)>1)errors.push(['overlap',j+1,i+1,Math.floor(overlap(items[j],r))]);
      const tag=pieces[i].querySelector(host?'.ct-tag':'.ct-medal');
      if(tag.scrollWidth>tag.clientWidth+1)errors.push(['tag',i+1,tag.scrollWidth,tag.clientWidth]);
    }
    for(const el of document.querySelectorAll('.ct-top,.ct-bottom,.ct-stage,.ct-privateHead,.ct-mobileBar,.ct-viewTools')){
      if(el.scrollWidth>el.clientWidth+2)errors.push(['overflow',el.className]);
    }
    for(const el of document.querySelectorAll('.ct-top button,.ct-bottom button,.ct-privateHead button,.ct-mobileBar button')){
      const r=get(el);
      if(r.width&&(!viewport(r)||!el.contains(document.elementFromPoint(r.x+.5*r.width,r.y+.5*r.height))))errors.push(['button',el.textContent]);
    }
    const scale=Number(banner.style.getPropertyValue('--fit')||1);
    const fonts=[...banner.querySelectorAll(host?'strong,.ct-use,.ct-coord,b':'.ct-result,.ct-when,.ct-data h2,.ct-reading strong')].filter(el=>el.offsetHeight>0);
    const minFont=Math.min(...fonts.map(el=>parseFloat(getComputedStyle(el).fontSize)*scale));
    return {host,count,label,scale,minFont:+minFont.toFixed(1),size:+items[0].width.toFixed(1),
      triangles:Number(canvas?.dataset.triangles),lens:Number(canvas?.dataset.lens),errors};
  },{host:privateDesk,count,kind:report.renderer});
  return d;
}
async function run(v){
  const [w,h,side=0,bottom=0,top=0]=v;
  const id=w+'x'+h+(bottom?'-safe':'');
  const a=await openExample(browser,w,h);
  const {p,cdp,tap,ready,snap}=a;
  if(bottom)await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:side,right:side,top,bottom}});
  const results=[];
  const angles=async(host,n,phase)=>{
    const cur=[];
    for(let i=0;i<3;i++){
      if(i)await tap('切换牌桌视角');
      await ready();
      const test=await validate(a,host,n);
      results.push({phase,...test});cur.push(test);
      const evidence=['667x320','390x844','1440x900'].includes(id)&&n===13&&phase!=='山洪';
      if(evidence||test.errors.length)await snap('机位-'+id+'-'+phase+'-'+test.label);
    }
    assert.equal(new Set(cur.map(t=>t.lens)).size,3,'camera unchanged');
    await tap('切换牌桌视角');
  };
  try{
    await ready();
    await angles(false,8,'八人');
    for(let i=0;i<5;i++)await tap('增加人数');
    await angles(false,13,'公开');
    await tap('下一幕','下一幕','下一幕');
    await angles(false,13,'山洪');
    await a.safe('public');
    await tap('私桌试玩','已停止共享，进入 13 人私桌');
    if(await p.locator('.ct-mobileSwap').isVisible())await tap('3D 私桌');
    await angles(true,13,'私桌');
    const audit=await a.close();
    report.cases.push({id,results,audit});
    const bad=results.filter(r=>r.errors.length);
    console.log(id,Math.min(...results.map(x=>x.minFont)),bad.length?JSON.stringify(bad.map(r=>[r.phase,r.label,r.errors.slice(0,2)])):'PASS');
  }catch(error){await snap('视角异常-'+id).catch(()=>{});throw error;}
}
try{
  const filter=process.argv.slice(3);
  for(const v of views)if(!filter.length||filter.includes(v[0]+'x'+v[1]+(v[3]?'-safe':'')))await run(v);
  assert.ok(report.cases.length>0);
  assert.ok(report.cases.every(c=>c.results.every(r=>!r.errors.length)),'check camera layout');
}finally{save('angles-'+report.renderer,report);await browser.close();}
