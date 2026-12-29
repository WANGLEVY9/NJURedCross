/* global document, getComputedStyle, requestAnimationFrame */
// Walk the physical seat numbers around the finished public table, including
// the in-between counts where two neighbouring pieces can be closest.
import assert from 'node:assert/strict';
import { launch, openExample, file, hash, save } from './climate-browser.mjs';

const browser=await launch();
const views=[[1280,744],[1536,893],[1440,900],[1280,720],[1920,1080],[1024,768],[1366,768],
  [1180,820],[1280,600],[1024,576],[667,320],[568,320],[320,568],[390,844],[360,640],
  [844,390],[768,1024],[667,320,44,21,0],[390,844,0,34,47],[844,390,47,21,0],
  [640,360],[375,667],[375,812],[412,915],[959,540],[961,541],[700,700]];
const report={sha256:hash(file),browser:browser.version(),cases:[]};
async function check(){
  const get=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
  const bounds=el=>el.getBoundingClientRect();
  const stage=get('.ct-stage');
  const res=[];
  const overlap=(r,s)=>Math.min(Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top),Math.min(r.right,s.right)-Math.max(r.left,s.left));
  async function change(button){
    const old=get('.ct-core');
    get('button[aria-label="'+button+'"]').click();
    const start=performance.now();
    while(old.isConnected){
      if(performance.now()-start>2500)throw Error('Stage did not update');
      await new Promise(r=>requestAnimationFrame(r));
    }
  }
  const start=all('.ct-token').length<9?5:13;
  const step=start===5?1:-1;
  while(all('.ct-token').length!==start)await change(start===5?'减少人数':'增加人数');
  for(let n=start;n>=5&&n<=13;n+=step){
    if(n!==start)await change(step>0?'增加人数':'减少人数');
    for(let j=0;j<3;j++){
      const angle=get('.ct-angle').textContent;
      const pieces=all('.ct-token'),plates=all('.ct-token .ct-medal'),numbers=all('.ct-token .ct-medal b');
      const center=all('.ct-card,.ct-when,.ct-data h2,.ct-instrument,.ct-result,.ct-result>span').map(bounds);
      const errors=[];
      const check=(ok,...note)=>{if(!ok)errors.push(note);};
      check(stage.dataset.render==='webgl'&&Number(get('.ct-surface').dataset.triangles)>32000,'renderer');
      check(numbers.length===n&&plates.length===n&&pieces.length===n,'count');
      let gap=Infinity,offset=0;
      for(let i=0;i<n;i++){
        const r=bounds(pieces[i]),p=bounds(plates[i]),b=bounds(numbers[i]);
        const mid=Math.abs(r.left+r.width/2-p.left-p.width/2);
        offset=Math.max(offset,mid);
        check(numbers[i].innerText===String(i+1),'digit',i+1);
        check(mid<.1&&b.left>=p.left&&b.right<=p.right,'alignment',i+1);
        check(plates[i].scrollWidth<=plates[i].clientWidth+1,'clipping',i+1);
        for(const rect of center)check(Math.max(overlap(r,rect),overlap(p,rect))<.5,'content',i+1);
        for(let k=0;k<i;k++){
          const d=-Math.max(...[bounds(pieces[k]),bounds(plates[k])].flatMap(s=>[overlap(s,r),overlap(s,p)]));
          gap=Math.min(gap,d);
          check(d>-.5,'neighbour',i+1,k+1);
        }
      }
      res.push({n,angle,minGap:+gap.toFixed(2),maxOffset:+offset.toFixed(3),
        font:+parseFloat(getComputedStyle(numbers[0]).fontSize).toFixed(1),errors});
      get('.ct-angle').click();
    }
  }
  return res;
}
try{
  for(const mobile of [false,true]){
    const batch=views.filter(([w])=>(w<1000)===mobile);
    const a=await openExample(browser,batch[0][0],batch[0][1]);
    await a.ready();
    // The flood example contains a departure flag as well as double-digit labels.
    await a.tap('下一幕','下一幕','下一幕');
    await a.p.waitForSelector('.ct-departed');
    for(const [w,h,side=0,bottom=0,top=0] of batch){
      await a.cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{left:side,right:side,top,bottom}});
      await a.p.setViewportSize({width:w,height:h});
      await a.ready();
      const id=w+'x'+h+(bottom?'-safe':'');
      const results=await a.p.evaluate(check);
      report.cases.push({id,results});
      const bad=results.filter(t=>t.errors.length);
      console.log(id,bad.length?JSON.stringify(bad.slice(0,3)):'PASS');
      if(bad.length)await a.snap('座号检查-'+id);
    }
    await a.safe('public');await a.close();
  }
  assert.ok(report.cases.every(x=>x.results.length===27&&x.results.every(t=>!t.errors.length)));
}finally{save('seats',report);await browser.close();}
